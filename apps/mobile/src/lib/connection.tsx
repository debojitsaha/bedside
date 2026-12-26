// One live connection to the paired computer: pairing, reconnects, pings,
// the latest media state, and a typed send().
import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { HostMsg, PROTOCOL_VERSION, type ClientMsg, type SessionState } from '@bedside/protocol';
import { PinnedSocket } from '../../modules/pinned-socket';
import { loadComputer, saveComputer, type Computer } from './storage';

export type Status = 'unpaired' | 'connecting' | 'connected' | 'offline' | 'unsupported';

interface Connection {
  status: Status;
  computer: Computer | null;
  sessions: SessionState[];
  error: string | null;
  send: (m: ClientMsg) => void;
  pair: (c: Computer) => Promise<void>;
  forget: () => Promise<void>;
}

const Ctx = createContext<Connection | null>(null);

const BACKOFF = [1000, 2000, 5000, 10000];

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [computer, setComputer] = useState<Computer | null>(null);
  const [status, setStatus] = useState<Status>(PinnedSocket ? 'unpaired' : 'unsupported');
  const [sessions, setSessions] = useState<SessionState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = useRef(true);
  const current = useRef<Computer | null>(null);

  const open = useCallback((c: Computer) => {
    if (!PinnedSocket) return;
    if (retry.current) clearTimeout(retry.current);
    current.current = c;
    setStatus('connecting');
    PinnedSocket.connect(`wss://${c.addr}`, c.fp);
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
          name: Constants.deviceName ?? 'iPhone',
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
            setError(null);
            setStatus('connected');
            const c = current.current;
            if (c && c.token !== msg.token) {
              const saved: Computer = { addr: c.addr, fp: c.fp, name: msg.host, token: msg.token };
              current.current = saved;
              setComputer(saved);
              saveComputer(saved);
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
        setStatus('offline');
        if (reason !== 'closed') setError(reason);
        const c = current.current;
        if (!c || !active.current) return;
        const wait = BACKOFF[Math.min(attempt.current, BACKOFF.length - 1)];
        attempt.current += 1;
        retry.current = setTimeout(() => open(c), wait);
      }),
    ];
    const ping = setInterval(() => {
      if (current.current) socket.send(JSON.stringify({ t: 'ping' }));
    }, 5000);
    // iOS suspends us in the background; close cleanly and reconnect on return.
    const appState = AppState.addEventListener('change', (s) => {
      active.current = s === 'active';
      const c = current.current;
      if (s === 'active' && c) {
        attempt.current = 0;
        open(c);
      } else if (s === 'background') {
        socket.close();
        setStatus('offline');
      }
    });
    loadComputer().then((c) => {
      if (c) {
        setComputer(c);
        open(c);
      }
    });
    return () => {
      subs.forEach((s) => s.remove());
      appState.remove();
      clearInterval(ping);
    };
  }, [open]);

  const send = useCallback((m: ClientMsg) => {
    PinnedSocket?.send(JSON.stringify(m));
  }, []);

  const pair = useCallback(
    async (c: Computer) => {
      attempt.current = 0;
      setComputer(c);
      setError(null);
      open(c);
    },
    [open],
  );

  const forget = useCallback(async () => {
    current.current = null;
    if (retry.current) clearTimeout(retry.current);
    PinnedSocket?.close();
    setComputer(null);
    setSessions([]);
    setStatus(PinnedSocket ? 'unpaired' : 'unsupported');
    await saveComputer(null);
  }, []);

  return (
    <Ctx.Provider value={{ status, computer, sessions, error, send, pair, forget }}>{children}</Ctx.Provider>
  );
}

export function useConnection(): Connection {
  const c = useContext(Ctx);
  if (!c) throw new Error('useConnection outside ConnectionProvider');
  return c;
}
