// One live connection to the chosen computer: pairing, switching between
// paired computers, reconnects, pings, the latest media state and send().
import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { HostMsg, PROTOCOL_VERSION, type ClientMsg, type SessionState } from '@bedside/protocol';
import { PinnedSocket } from '../../modules/pinned-socket';
import { loadActive, loadComputers, saveActive, saveComputers, type Computer } from './storage';

/**
 * unpaired: no computers saved. idle: computers saved, none chosen (the user
 * disconnected). offline: chosen computer unreachable, retrying.
 */
export type Status = 'unpaired' | 'idle' | 'connecting' | 'connected' | 'offline' | 'unsupported';

interface Connection {
  status: Status;
  /** The computer the remote controls, if any. */
  computer: Computer | null;
  computers: Computer[];
  sessions: SessionState[];
  error: string | null;
  send: (m: ClientMsg) => void;
  /** Save a computer from its pairing QR code and switch to it. */
  pair: (c: Computer) => Promise<void>;
  /** Switch to a saved computer. */
  connectTo: (fp: string) => Promise<void>;
  /** Drop the connection now and retry straight away. */
  reconnect: () => void;
  /** Stop controlling any computer; saved ones stay. */
  disconnect: () => Promise<void>;
  /** Remove a saved computer. */
  forget: (fp: string) => Promise<void>;
}

const Ctx = createContext<Connection | null>(null);

const BACKOFF = [1000, 2000, 5000, 10000];

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [computers, setComputers] = useState<Computer[]>([]);
  const [computer, setComputer] = useState<Computer | null>(null);
  const [status, setStatus] = useState<Status>(PinnedSocket ? 'unpaired' : 'unsupported');
  const [sessions, setSessions] = useState<SessionState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const foreground = useRef(true);
  const current = useRef<Computer | null>(null);
  const live = useRef(false);
  const list = useRef<Computer[]>([]);

  const setList = useCallback(async (next: Computer[]) => {
    list.current = next;
    setComputers(next);
    await saveComputers(next);
  }, []);

  const open = useCallback((c: Computer) => {
    if (!PinnedSocket) return;
    if (retry.current) clearTimeout(retry.current);
    current.current = c;
    live.current = false;
    setComputer(c);
    setSessions([]);
    setStatus('connecting');
    PinnedSocket.connect(`wss://${c.addr}`, c.fp);
  }, []);

  const stop = useCallback(() => {
    current.current = null;
    live.current = false;
    if (retry.current) clearTimeout(retry.current);
    PinnedSocket?.close();
    setComputer(null);
    setSessions([]);
    setError(null);
  }, []);

  useEffect(() => {
    if (!PinnedSocket) return;
    const socket = PinnedSocket;
    const subs = [
      socket.addListener('onOpen', () => {
        const c = current.current;
        if (!c) return;
        const hello: ClientMsg = {
          t: 'hello',
          name: Constants.deviceName ?? 'Phone',
          v: PROTOCOL_VERSION,
          ...(c.token ? { token: c.token } : { pin: c.pin }),
        };
        socket.send(JSON.stringify(hello));
      }),
      socket.addListener('onMessage', ({ data }) => {
        const parsed = HostMsg.safeParse(JSON.parse(data));
        if (!parsed.success) return;
        const msg = parsed.data;
        switch (msg.t) {
          case 'welcome': {
            attempt.current = 0;
            live.current = true;
            setError(null);
            setStatus('connected');
            const c = current.current;
            if (c && (c.token !== msg.token || c.name !== msg.host)) {
              const saved: Computer = { addr: c.addr, fp: c.fp, name: msg.host, token: msg.token };
              current.current = saved;
              setComputer(saved);
              setList(list.current.map((x) => (x.fp === saved.fp ? saved : x)));
            }
            break;
          }
          case 'state':
            setSessions(msg.sessions);
            break;
          case 'error':
            setError(msg.msg);
            break;
          case 'pong':
            break;
        }
      }),
      socket.addListener('onClose', ({ reason }) => {
        live.current = false;
        const c = current.current;
        if (!c) return;
        setStatus('offline');
        if (reason !== 'closed') setError(reason);
        if (!foreground.current) return;
        const wait = BACKOFF[Math.min(attempt.current, BACKOFF.length - 1)];
        attempt.current += 1;
        retry.current = setTimeout(() => open(c), wait);
      }),
    ];
    const ping = setInterval(() => {
      if (live.current) socket.send(JSON.stringify({ t: 'ping' }));
    }, 5000);
    // Phones suspend us in the background: close cleanly, reconnect on return.
    const appState = AppState.addEventListener('change', (s) => {
      foreground.current = s === 'active';
      const c = current.current;
      if (s === 'active' && c && !live.current) {
        attempt.current = 0;
        open(c);
      } else if (s === 'background' && c) {
        live.current = false;
        if (retry.current) clearTimeout(retry.current);
        socket.close();
        setStatus('offline');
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
  }, [open, setList]);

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
    <Ctx.Provider
      value={{ status, computer, computers, sessions, error, send, pair, connectTo, reconnect, disconnect, forget }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useConnection(): Connection {
  const c = useContext(Ctx);
  if (!c) throw new Error('useConnection outside ConnectionProvider');
  return c;
}
