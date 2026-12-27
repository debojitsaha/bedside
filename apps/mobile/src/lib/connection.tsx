// One live connection to the chosen computer: pairing (QR or typed), switching
// between paired computers, reconnects, pings, the latest state the computer
// reports (media sessions, volume, extension, sleep timer), and the computers
// Bonjour / NSD finds on the Wi-Fi while a screen asks for discovery.
//
// Sending never waits: a message goes straight to the native socket (which
// queues it off the JS thread), or, while a dropped socket comes back, is held
// for up to a second (longer in the background) and sent once the computer says
// welcome. A socket that has been quiet for longer than a ping round (the app
// was suspended, say, and a lock screen tap just woke it) is asked first and the
// tap goes out on its answer. A watchdog pings every few seconds and reopens a
// socket that stopped answering, so a half-dead connection doesn't swallow taps
// until TCP gives up.
import Constants from 'expo-constants';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { HostMsg, positionNow, PROTOCOL_VERSION, type ClientMsg, type SessionState } from '@bedside/protocol';
import { BedsideNative, type DiscoveredService } from '../../modules/bedside-native';
import { PinnedSocket } from '../../modules/pinned-socket';
import { agentError, closeReason, isFatal } from './errors';
import {
  ConnectionContext,
  VolumeContext,
  type Connection,
  type ExtensionState,
  type PendingPair,
  type SleepState,
  type Status,
  type VolumeState,
} from './connectionContext';
import { ConnectionEffects } from './effects';
import { loadActive, loadComputers, saveActive, saveComputers, type Computer } from './storage';
import { createStore } from './store';

export { ConnectionContext, useConnection, useVolume, useVolumeStore } from './connectionContext';
export type { Connection, ExtensionState, PendingPair, SleepState, Status, VolumeState } from './connectionContext';

const BACKOFF = [1000, 2000, 5000, 10000];
const DEFAULT_PORT = 47900;
/** How long discovery runs before a saved computer it hasn't seen counts as offline. */
const DISCOVERY_SETTLE_MS = 5000;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
/** Ping cadence while connected. */
const PING_MS = 4000;
/** Nothing heard for this long (two pings unanswered and then some): the socket is dead. */
const SILENT_MS = 10000;
/** After a return to the foreground, a ping must be answered within this. */
const PROBE_MS = 2500;
/** A connect that hasn't reached welcome by now is retried. */
const CONNECT_TIMEOUT_MS = 8000;
/** Messages sent while the socket reconnects are kept this long (in the foreground a late tap would surprise). */
const HOLD_MS = 1000;
/**
 * In the background (lock screen controls, volume buttons, shortcuts) or while a
 * quiet socket is checked, longer: a tap that woke the app has to wait for a
 * reconnect.
 */
const HOLD_LONG_MS = 8000;
const HOLD_MAX = 24;
/** Nothing heard for longer than this (a pong is due every PING_MS): check the socket before trusting it with a tap. */
const QUIET_MS = PING_MS + 2000;
/** An optimistic change shows for at most this long without the computer agreeing. */
const OPTIMISTIC_MS = 2000;

interface Override {
  patch: Partial<SessionState>;
  until: number;
}

/** Keeps the optimistic changes the computer hasn't confirmed yet (and that haven't expired). */
function settle(over: Record<string, Override>, host: SessionState[], now = Date.now()): Record<string, Override> {
  const next: Record<string, Override> = {};
  for (const [id, o] of Object.entries(over)) {
    if (now > o.until) continue;
    const h = host.find((s) => s.id === id);
    if (!h) continue;
    const mine = { ...h, ...o.patch };
    const waiting = (Object.keys(o.patch) as (keyof SessionState)[]).some((k) => {
      if (k === 'at') return false;
      if (k === 'pos_ms') return Math.abs(positionNow(h, now) - positionNow(mine, now)) > 2500;
      const a = h[k];
      const b = o.patch[k];
      // Arrays (audio tracks) come as new objects in every frame: compare what they hold.
      return typeof b === 'object' && b !== null ? JSON.stringify(a) !== JSON.stringify(b) : a !== b;
    });
    if (waiting) next[id] = o;
  }
  return next;
}

/** Messages worth sending late; pointer moves and pings go stale at once. */
function holdable(m: ClientMsg): boolean {
  return m.t !== 'ping' && m.t !== 'move' && m.t !== 'scroll' && m.t !== 'hello';
}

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
  const [hostSessions, setHostSessions] = useState<SessionState[]>([]);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [error, setError] = useState<string | null>(null);
  const volume = useMemo(() => createStore<VolumeState | null>(null), []);
  const [extension, setExtension] = useState<ExtensionState | null>(null);
  const [sleep, setSleep] = useState<SleepState | null>(null);
  const [features, setFeatures] = useState<string[]>([]);
  const [pending, setPendingState] = useState<PendingPair | null>(null);
  const [synced, setSynced] = useState(false);
  const [services, setServices] = useState<Record<string, DiscoveredService>>({});
  const [settled, setSettled] = useState(false);
  const discoveryUsers = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepAlive = useRef(false);
  const lastFp = useRef<string | null>(null);
  const attempt = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** When that retry is due (0: none). */
  const retryAt = useRef(0);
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
  /** When anything last came in from the computer. */
  const lastRx = useRef(0);
  /** A ping sent on return to the foreground, waiting for its answer. */
  const probeAt = useRef(0);
  /** When the current connect began (0 once welcome arrives). */
  const openedAt = useRef(0);
  /** Sent while the socket was down: flushed after welcome if still fresh. */
  const held = useRef<{ m: ClientMsg; until: number }[]>([]);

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
    held.current = [];
    setHostSessions([]);
    setOverrides({});
    volume.set(null);
    setExtension(null);
    setSleep(null);
    setFeatures([]);
    setSynced(false);
  }, [volume]);

  /** quiet: a retry or a return from the background; the screen keeps what it shows until the computer answers. */
  const open = useCallback(
    (c: Computer, quiet = false) => {
      if (!PinnedSocket) return;
      if (retry.current) clearTimeout(retry.current);
      retryAt.current = 0;
      mode.current = 'remote';
      halted.current = false;
      current.current = c;
      lastFp.current = c.fp;
      openedAt.current = Date.now();
      probeAt.current = 0;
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
    retryAt.current = 0;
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
      openedAt.current = 0;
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
      // Taps made during a brief reconnect still count, if they're recent.
      flush();
    };

    /** Sends what was held, if it's still fresh. */
    const flush = () => {
      const now = Date.now();
      const fresh = held.current.filter((h) => h.until >= now);
      held.current = [];
      for (const h of fresh) socket.send(JSON.stringify(h.m));
    };

    /** The socket closed or went silent: show offline and retry with backoff. */
    const lost = (reason: string) => {
      live.current = false;
      openedAt.current = 0;
      probeAt.current = 0;
      const c = current.current;
      // Closed because the app went to the background: it reopens on return
      // (unless lock screen controls keep it going there).
      if (!c || (!foreground.current && !keepAlive.current)) return;
      setStatus('offline');
      const why = closeReason(reason);
      if (why) setError((e) => e ?? why);
      if (halted.current) return;
      if (retry.current) clearTimeout(retry.current);
      // A tap is waiting (e.g. a lock screen command that woke the app): no first backoff.
      const waiting = attempt.current === 0 && held.current.some((h) => h.until >= Date.now());
      const wait = waiting ? 0 : BACKOFF[Math.min(attempt.current, BACKOFF.length - 1)];
      attempt.current += 1;
      retryAt.current = Date.now() + wait;
      retry.current = setTimeout(() => open(c, true), wait);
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
        lastRx.current = Date.now();
        probeAt.current = 0;
        // The quiet socket answered: send what waited on it.
        if (live.current && held.current.length) flush();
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
            setHostSessions(msg.sessions);
            setOverrides((o) => (Object.keys(o).length ? settle(o, msg.sessions) : o));
            setSynced(true);
            break;
          case 'volume':
            volume.set({ level: msg.level, muted: msg.muted });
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
        lost(reason);
      }),
    ];
    const sendPing = () => {
      if (live.current) socket.send(JSON.stringify({ t: 'ping' }));
    };
    const ping = setInterval(sendPing, PING_MS);
    // Watchdog: a socket that stopped answering (Wi-Fi power save, the computer
    // slept, a NAT dropped it) is closed and reopened, instead of eating taps.
    const checkSocket = () => {
      if (mode.current !== 'remote' || !current.current) return;
      const now = Date.now();
      const silent = live.current && now - lastRx.current > SILENT_MS;
      const probeFailed = live.current && probeAt.current > 0 && now - probeAt.current > PROBE_MS;
      const stuck = !live.current && openedAt.current > 0 && now - openedAt.current > CONNECT_TIMEOUT_MS;
      if (!silent && !probeFailed && !stuck) return;
      socket.close();
      lost('timed out');
    };
    const watchdog = setInterval(checkSocket, 1000);
    // Android stops JS timers in the background, so the computer would drop the
    // phone for not pinging. While lock screen controls or volume buttons keep
    // the app up there, a native heartbeat each second does the timers' work.
    let beats = 0;
    const heartbeat =
      Platform.OS === 'android'
        ? BedsideNative.onHeartbeat(() => {
            if (foreground.current) return;
            beats += 1;
            if (beats % (PING_MS / 1000) === 0) sendPing();
            const c = current.current;
            if (c && !live.current && retryAt.current && Date.now() >= retryAt.current) open(c, true);
            checkSocket();
          })
        : null;
    // Phones suspend us in the background: close cleanly, reconnect on return.
    const appState = AppState.addEventListener('change', (s) => {
      foreground.current = s === 'active';
      if (mode.current !== 'remote') return;
      const c = current.current;
      if (s === 'active' && c && !live.current && !halted.current) {
        attempt.current = 0;
        open(c, true);
      } else if (s === 'active' && c && live.current) {
        // Kept open in the background: check it still answers before trusting it
        // (and don't count the time asleep as silence).
        lastRx.current = Date.now();
        probeAt.current = Date.now();
        socket.send(JSON.stringify({ t: 'ping' }));
      } else if (s === 'background' && c && !keepAlive.current) {
        live.current = false;
        if (retry.current) clearTimeout(retry.current);
        retryAt.current = 0;
        socket.close();
      }
    });
    (async () => {
      const saved = await loadComputers();
      list.current = saved;
      setComputers(saved);
      const fp = await loadActive();
      lastFp.current = fp;
      const c = saved.find((x) => x.fp === fp);
      if (c) open(c);
      else setStatus(saved.length ? 'idle' : 'unpaired');
    })();
    return () => {
      subs.forEach((s) => s.remove());
      appState.remove();
      clearInterval(ping);
      clearInterval(watchdog);
      heartbeat?.remove();
    };
  }, [open, setList, setPending, finishConfirm, volume]);

  const send = useCallback((m: ClientMsg) => {
    const now = Date.now();
    const hold = (ms: number) => {
      held.current = [...held.current.filter((h) => h.until >= now), { m, until: now + ms }].slice(-HOLD_MAX);
    };
    if (live.current) {
      // Quiet for longer than a ping round: the app was likely suspended (a lock
      // screen tap just woke it) and the socket may be dead. Ask, and send on the answer;
      // if none comes the watchdog reopens the socket and welcome sends it.
      if (holdable(m) && (held.current.some((h) => h.until >= now) || now - lastRx.current > QUIET_MS)) {
        hold(HOLD_LONG_MS);
        if (!probeAt.current) {
          probeAt.current = now;
          PinnedSocket?.send(JSON.stringify({ t: 'ping' }));
        }
        return;
      }
      PinnedSocket?.send(JSON.stringify(m));
      return;
    }
    // Reconnecting: hold it briefly rather than drop the tap.
    if (mode.current !== 'remote' || !current.current || !holdable(m)) return;
    hold(foreground.current ? HOLD_MS : HOLD_LONG_MS);
  }, []);

  const optimistic = useCallback((session: string, patch: Partial<SessionState>) => {
    const until = Date.now() + OPTIMISTIC_MS;
    setOverrides((o) => ({ ...o, [session]: { patch: { ...o[session]?.patch, ...patch }, until } }));
    // Drop it when it expires, even if no state frame comes.
    setTimeout(() => {
      const now = Date.now();
      setOverrides((o) => {
        const keep = Object.entries(o).filter(([, v]) => v.until >= now);
        return keep.length === Object.keys(o).length ? o : Object.fromEntries(keep);
      });
    }, OPTIMISTIC_MS + 50);
  }, []);

  const sessions = useMemo(() => {
    const now = Date.now();
    if (!Object.keys(overrides).length) return hostSessions;
    return hostSessions.map((s) => {
      const o = overrides[s.id];
      return o && now <= o.until ? { ...s, ...o.patch } : s;
    });
  }, [hostSessions, overrides]);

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
    (addr: string, pin: string, name?: string) => {
      if (!PinnedSocket) return;
      const a = normalizeAddr(addr);
      before.current = current.current;
      stop();
      setStatus(list.current.length ? 'idle' : 'unpaired');
      mode.current = 'probe';
      probeOpen.current = false;
      setPending({ addr: a, name: name || a.replace(/:\d+$/, ''), pin, fp: null, error: null });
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

  const resume = useCallback(() => {
    if (current.current) return true;
    const c = list.current.find((x) => x.fp === lastFp.current) ?? list.current[0];
    if (!c) return false;
    saveActive(c.fp);
    attempt.current = 0;
    setError(null);
    open(c);
    return true;
  }, [open]);

  const setKeepAlive = useCallback((on: boolean) => {
    keepAlive.current = on;
  }, []);

  // Discovery: one native browse while any screen wants it.
  useEffect(() => {
    const found = BedsideNative.onService((svc) => setServices((m) => ({ ...m, [svc.name]: svc })));
    const lost = BedsideNative.onServiceLost(({ name }) =>
      setServices((m) => {
        if (!(name in m)) return m;
        const next = { ...m };
        delete next[name];
        return next;
      }),
    );
    return () => {
      found.remove();
      lost.remove();
      if (discoveryUsers.current > 0) BedsideNative.stopDiscovery();
    };
  }, []);

  const startDiscovery = useCallback(() => {
    discoveryUsers.current += 1;
    if (discoveryUsers.current === 1) {
      BedsideNative.startDiscovery();
      settleTimer.current = setTimeout(() => setSettled(true), DISCOVERY_SETTLE_MS);
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      discoveryUsers.current -= 1;
      if (discoveryUsers.current === 0) {
        BedsideNative.stopDiscovery();
        if (settleTimer.current) clearTimeout(settleTimer.current);
        setSettled(false);
        setServices({});
      }
    };
  }, []);

  const discovered = useMemo(() => Object.values(services), [services]);

  const online = useMemo(() => {
    const seen = new Set(discovered.map((d) => d.fp?.toLowerCase()).filter(Boolean));
    const map: Record<string, boolean> = {};
    for (const c of computers) {
      if (seen.has(c.fp)) map[c.fp] = true;
      else if (settled) map[c.fp] = false;
    }
    return map;
  }, [discovered, computers, settled]);

  // A saved computer that moved to a new address (DHCP): remember it, and retry there if it was unreachable.
  useEffect(() => {
    let changed = false;
    const next = list.current.map((c) => {
      const d = discovered.find((x) => x.fp?.toLowerCase() === c.fp && IPV4.test(x.host));
      const addr = d ? `${d.host}:${d.port}` : c.addr;
      if (addr === c.addr) return c;
      changed = true;
      return { ...c, addr };
    });
    if (!changed) return;
    setList(next);
    const c = current.current && next.find((x) => x.fp === current.current?.fp);
    if (!c || c.addr === current.current?.addr) return;
    if (mode.current === 'remote' && !live.current) {
      attempt.current = 0;
      open(c, true);
    } else current.current = c;
  }, [discovered, open, setList]);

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

  // One value object per change that matters, so consumers don't re-render
  // on every provider render.
  const value = useMemo<Connection>(
    () => ({
      status,
      computer,
      computers,
      sessions,
      error,
      extension,
      sleep,
      features,
      online,
      discovered,
      startDiscovery,
      synced,
      pending,
      send,
      optimistic,
      pair,
      pairManual,
      confirmPair,
      cancelPair,
      connectTo,
      reconnect,
      disconnect,
      forget,
      resume,
      setKeepAlive,
    }),
    [
      status,
      computer,
      computers,
      sessions,
      error,
      extension,
      sleep,
      features,
      online,
      discovered,
      startDiscovery,
      synced,
      pending,
      send,
      optimistic,
      pair,
      pairManual,
      confirmPair,
      cancelPair,
      connectTo,
      reconnect,
      disconnect,
      forget,
      resume,
      setKeepAlive,
    ],
  );

  return (
    <ConnectionContext.Provider value={value}>
      <VolumeContext.Provider value={volume}>
        {children}
        <ConnectionEffects />
      </VolumeContext.Provider>
    </ConnectionContext.Provider>
  );
}
