// One live connection to the chosen computer: pairing (QR or typed), switching
// between paired computers, reconnects, pings, and the latest state the
// computer reports (media sessions, volume, extension, sleep timer).
import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { HostMsg, PROTOCOL_VERSION, type ClientMsg, type SessionState } from '@bedside/protocol';
import { PinnedSocket } from '../../modules/pinned-socket';
import { agentError, closeReason, isFatal } from './errors';
import { loadActive, loadComputers, saveActive, saveComputers, type Computer } from './storage';

/**
 * unpaired: no computers saved. idle: computers saved, none chosen (the user
 * disconnected). offline: chosen computer unreachable, retrying.
 */
export type Status = 'unpaired' | 'idle' | 'connecting' | 'connected' | 'offline' | 'unsupported';

export interface VolumeState {
  level: number;
  muted: boolean;
}
export interface ExtensionState {
  connected: boolean;
  browser?: string;
}
export interface SleepState {
  ends_at: number | null;
  end_of_episode?: boolean;
}

/** A typed-in pairing: address and PIN known, certificate seen (fp) once the socket opens. */
export interface PendingPair {
  addr: string;
  /** What to call the computer until it says its name. */
  name: string;
  pin: string;
  fp: string | null;
  error: string | null;
}

export interface Connection {
  status: Status;
  /** The computer the remote controls, if any. */
  computer: Computer | null;
  computers: Computer[];
  sessions: SessionState[];
  error: string | null;
  volume: VolumeState | null;
  extension: ExtensionState | null;
  sleep: SleepState | null;
  /** Optional agent features from welcome: volume, sleep, open, trackpad. */
  features: string[];
  /** Saved computers seen on the network (Phase 3 discovery); missing = unknown. */
  online: Record<string, boolean>;
  pending: PendingPair | null;
  send: (m: ClientMsg) => void;
  /** Save a computer from its pairing QR code and switch to it. */
  pair: (c: Computer) => Promise<void>;
  /** Typed pairing, step 1: open the address and show its certificate's match code. */
  pairManual: (addr: string, pin: string) => void;
  /** Step 2, after the codes match: send the PIN. Resolves true once paired. */
  confirmPair: () => Promise<boolean>;
  cancelPair: () => void;
  /** Switch to a saved computer. */
  connectTo: (fp: string) => Promise<void>;
  /** Drop the connection now and retry straight away. */
  reconnect: () => void;
  /** Stop controlling any computer; saved ones stay. */
  disconnect: () => Promise<void>;
  /** Remove a saved computer. */
  forget: (fp: string) => Promise<void>;
}

export const ConnectionContext = createContext<Connection | null>(null);

const BACKOFF = [1000, 2000, 5000, 10000];
const DEFAULT_PORT = 47900;
const NOT_DISCOVERED: Record<string, boolean> = {};

/** "192.168.1.20" -> "192.168.1.20:47900"; trims spaces and a pasted scheme. */
export function normalizeAddr(addr: string): string {
  const a = addr.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  return /:\d+$/.test(a) ? a : `${a}:${DEFAULT_PORT}`;
}

/** remote: normal use. probe: typed pairing, socket open without a pin to read the cert. confirm: hello with the PIN sent. */
type Mode = 'remote' | 'probe' | 'confirm';

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [computers, setComputers] = useState<Computer[]>([]);
  const [computer, setComputer] = useState<Computer | null>(null);
  const [status, setStatus] = useState<Status>(PinnedSocket ? 'unpaired' : 'unsupported');
  const [sessions, setSessions] = useState<SessionState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolume] = useState<VolumeState | null>(null);
  const [extension, setExtension] = useState<ExtensionState | null>(null);
  const [sleep, setSleep] = useState<SleepState | null>(null);
  const [features, setFeatures] = useState<string[]>([]);
  const [pending, setPendingState] = useState<PendingPair | null>(null);
  const attempt = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const foreground = useRef(true);
  const current = useRef<Computer | null>(null);
  const live = useRef(false);
  /** A wrong PIN won't get better by retrying: wait for the user. */
  const halted = useRef(false);
  const list = useRef<Computer[]>([]);
  const mode = useRef<Mode>('remote');
  const pendingRef = useRef<PendingPair | null>(null);
  const probeOpen = useRef(false);
  const confirmDone = useRef<((ok: boolean) => void) | null>(null);
  /** The computer to go back to if a typed pairing is cancelled. */
  const before = useRef<Computer | null>(null);

  const setPending = useCallback((p: PendingPair | null) => {
    pendingRef.current = p;
    setPendingState(p);
  }, []);

  const setList = useCallback(async (next: Computer[]) => {
    list.current = next;
    setComputers(next);
    await saveComputers(next);
  }, []);

  const resetLive = useCallback(() => {
    live.current = false;
    setSessions([]);
    setVolume(null);
    setExtension(null);
    setSleep(null);
    setFeatures([]);
  }, []);

  /** quiet: a retry or a return from the background; the screen keeps what it shows until the computer answers. */
  const open = useCallback(
    (c: Computer, quiet = false) => {
      if (!PinnedSocket) return;
      if (retry.current) clearTimeout(retry.current);
      mode.current = 'remote';
      halted.current = false;
      current.current = c;
      if (quiet) live.current = false;
      else {
        resetLive();
        setComputer(c);
        setStatus('connecting');
      }
      PinnedSocket.connect(`wss://${c.addr}`, c.fp);
    },
    [resetLive],
  );

  const stop = useCallback(() => {
    current.current = null;
    if (retry.current) clearTimeout(retry.current);
    PinnedSocket?.close();
    resetLive();
    setComputer(null);
    setError(null);
  }, [resetLive]);

  const finishConfirm = useCallback((ok: boolean) => {
    confirmDone.current?.(ok);
    confirmDone.current = null;
  }, []);

  useEffect(() => {
    if (!PinnedSocket) return;
    const socket = PinnedSocket;
    const hello = (auth: { pin?: string; token?: string }) => {
      const msg: ClientMsg = { t: 'hello', name: Constants.deviceName ?? 'Phone', v: PROTOCOL_VERSION, ...auth };
      socket.send(JSON.stringify(msg));
    };

    const onWelcome = (msg: Extract<HostMsg, { t: 'welcome' }>) => {
      attempt.current = 0;
      live.current = true;
      setError(null);
      setStatus('connected');
      setFeatures(msg.features ?? []);
      const c = current.current;
      if (mode.current === 'confirm') {
        const p = pendingRef.current;
        if (!p?.fp) return;
        const saved: Computer = { addr: p.addr, fp: p.fp, name: msg.host, token: msg.token, os: msg.os, macs: msg.macs };
        mode.current = 'remote';
        current.current = saved;
        setComputer(saved);
        setList([...list.current.filter((x) => x.fp !== saved.fp && x.addr !== saved.addr), saved]);
        saveActive(saved.fp);
        setPending(null);
        finishConfirm(true);
        return;
      }
      if (c) {
        const saved: Computer = { addr: c.addr, fp: c.fp, name: msg.host, token: msg.token, os: msg.os, macs: msg.macs ?? c.macs };
        if (JSON.stringify(saved) !== JSON.stringify(c)) {
          current.current = saved;
          setComputer(saved);
          setList(list.current.map((x) => (x.fp === saved.fp ? saved : x)));
        }
      }
    };

    const subs = [
      socket.addListener('onOpen', (e) => {
        if (mode.current === 'probe') {
          probeOpen.current = true;
          const p = pendingRef.current;
          if (!p) return;
          const fp = e?.fp?.toLowerCase() ?? '';
          setPending(
            /^[0-9a-f]{64}$/.test(fp)
              ? { ...p, fp, error: null }
              : { ...p, error: "Couldn't read this computer's identity. Scan its pairing code instead." },
          );
          return;
        }
        if (mode.current === 'confirm') {
          hello({ pin: pendingRef.current?.pin });
          return;
        }
        const c = current.current;
        if (c) hello(c.token ? { token: c.token } : { pin: c.pin });
      }),
      socket.addListener('onMessage', ({ data }) => {
        let json: unknown;
        try {
          json = JSON.parse(data);
        } catch {
          return;
        }
        const parsed = HostMsg.safeParse(json);
        if (!parsed.success) return;
        const msg = parsed.data;
        switch (msg.t) {
          case 'welcome':
            onWelcome(msg);
            break;
          case 'state':
            setSessions(msg.sessions);
            break;
          case 'volume':
            setVolume({ level: msg.level, muted: msg.muted });
            break;
          case 'extension':
            setExtension({ connected: msg.connected, browser: msg.browser });
            break;
          case 'sleep':
            setSleep({ ends_at: msg.ends_at, end_of_episode: msg.end_of_episode });
            break;
          case 'error': {
            const text = agentError(msg.msg, msg.code);
            if (mode.current === 'confirm') {
              const p = pendingRef.current;
              if (p) setPending({ ...p, error: text });
              finishConfirm(false);
            } else {
              if (isFatal(msg.msg) && !live.current) halted.current = true;
              setError(text);
            }
            break;
          }
          case 'pong':
            break;
        }
      }),
      socket.addListener('onClose', ({ reason }) => {
        live.current = false;
        if (mode.current !== 'remote') {
          probeOpen.current = false;
          const p = pendingRef.current;
          if (p && !p.error && (!p.fp || mode.current === 'confirm')) {
            setPending({ ...p, error: closeReason(reason) ?? "Couldn't reach that address." });
          }
          finishConfirm(false);
          return;
        }
        const c = current.current;
        // Closed because the app went to the background: it reopens on return.
        if (!c || !foreground.current) return;
        setStatus('offline');
        const why = closeReason(reason);
        if (why) setError((e) => e ?? why);
        if (halted.current) return;
        const wait = BACKOFF[Math.min(attempt.current, BACKOFF.length - 1)];
        attempt.current += 1;
        retry.current = setTimeout(() => open(c, true), wait);
      }),
    ];
    const ping = setInterval(() => {
      if (live.current) socket.send(JSON.stringify({ t: 'ping' }));
    }, 5000);
    // Phones suspend us in the background: close cleanly, reconnect on return.
    const appState = AppState.addEventListener('change', (s) => {
      foreground.current = s === 'active';
      if (mode.current !== 'remote') return;
      const c = current.current;
      if (s === 'active' && c && !live.current && !halted.current) {
        attempt.current = 0;
        open(c, true);
      } else if (s === 'background' && c) {
        live.current = false;
        if (retry.current) clearTimeout(retry.current);
        socket.close();
      }
    });
    (async () => {
      const saved = await loadComputers();
      list.current = saved;
      setComputers(saved);
      const fp = await loadActive();
      const c = saved.find((x) => x.fp === fp);
      if (c) open(c);
      else setStatus(saved.length ? 'idle' : 'unpaired');
    })();
    return () => {
      subs.forEach((s) => s.remove());
      appState.remove();
      clearInterval(ping);
    };
  }, [open, setList, setPending, finishConfirm]);

  const send = useCallback((m: ClientMsg) => {
    if (live.current) PinnedSocket?.send(JSON.stringify(m));
  }, []);

  const pair = useCallback(
    async (c: Computer) => {
      // Re-pairing the same computer replaces its entry.
      await setList([...list.current.filter((x) => x.fp !== c.fp && x.addr !== c.addr), c]);
      await saveActive(c.fp);
      attempt.current = 0;
      setError(null);
      open(c);
    },
    [open, setList],
  );

  const pairManual = useCallback(
    (addr: string, pin: string) => {
      if (!PinnedSocket) return;
      const a = normalizeAddr(addr);
      before.current = current.current;
      stop();
      setStatus(list.current.length ? 'idle' : 'unpaired');
      mode.current = 'probe';
      probeOpen.current = false;
      setPending({ addr: a, name: a.replace(/:\d+$/, ''), pin, fp: null, error: null });
      PinnedSocket.connect(`wss://${a}`, '');
    },
    [stop, setPending],
  );

  const confirmPair = useCallback(() => {
    const p = pendingRef.current;
    if (!PinnedSocket || !p?.fp) return Promise.resolve(false);
    const socket = PinnedSocket;
    finishConfirm(false);
    setPending({ ...p, error: null });
    return new Promise<boolean>((resolve) => {
      confirmDone.current = resolve;
      mode.current = 'confirm';
      if (probeOpen.current) {
        const msg: ClientMsg = { t: 'hello', name: Constants.deviceName ?? 'Phone', v: PROTOCOL_VERSION, pin: p.pin };
        socket.send(JSON.stringify(msg));
      } else {
        // The probe socket went away: reconnect, now pinned to the cert the user checked.
        socket.connect(`wss://${p.addr}`, p.fp!);
      }
    });
  }, [finishConfirm, setPending]);

  const cancelPair = useCallback(() => {
    if (mode.current === 'remote') return;
    mode.current = 'remote';
    probeOpen.current = false;
    finishConfirm(false);
    PinnedSocket?.close();
    setPending(null);
    const back = before.current;
    before.current = null;
    if (back && list.current.some((x) => x.fp === back.fp)) open(back);
  }, [finishConfirm, open, setPending]);

  const connectTo = useCallback(
    async (fp: string) => {
      const c = list.current.find((x) => x.fp === fp);
      if (!c) return;
      await saveActive(fp);
      attempt.current = 0;
      setError(null);
      open(c);
    },
    [open],
  );

  const reconnect = useCallback(() => {
    const c = current.current;
    if (!c) return;
    attempt.current = 0;
    setError(null);
    open(c);
  }, [open]);

  const disconnect = useCallback(async () => {
    stop();
    await saveActive(null);
    setStatus(list.current.length ? 'idle' : 'unpaired');
  }, [stop]);

  const forget = useCallback(
    async (fp: string) => {
      if (current.current?.fp === fp) {
        stop();
        await saveActive(null);
      }
      const next = list.current.filter((x) => x.fp !== fp);
      await setList(next);
      if (!current.current) setStatus(next.length ? 'idle' : 'unpaired');
    },
    [stop, setList],
  );

  return (
    <ConnectionContext.Provider
      value={{
        status,
        computer,
        computers,
        sessions,
        error,
        volume,
        extension,
        sleep,
        features,
        online: NOT_DISCOVERED,
        pending,
        send,
        pair,
        pairManual,
        confirmPair,
        cancelPair,
        connectTo,
        reconnect,
        disconnect,
        forget,
      }}
    >
      {children}
    </ConnectionContext.Provider>
  );
}

export function useConnection(): Connection {
  const c = useContext(ConnectionContext);
  if (!c) throw new Error('useConnection outside ConnectionProvider');
  return c;
}
