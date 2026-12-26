// Mock connection for the web screenshot mode (?demo=<screen>): fixed data, no socket.
import { useMemo, type ReactNode } from 'react';

import type { SessionState } from '@bedside/protocol';
import { ConnectionContext, type Connection, type Status } from './connection';
import type { DemoScreen } from './demo';
import type { Computer } from './storage';

const FP_MAC = '7f3a91c24be0d8a1c6f05e2b9d7a3c4e1f0b8a6d5c3e2f1a0b9c8d7e6f5a4b3c';

const COMPUTERS: Computer[] = [
  { addr: '192.168.1.24:47900', name: 'MacBook Air', fp: FP_MAC, os: 'macos', token: 't' },
  { addr: '192.168.1.31:47900', name: 'Living Room PC', fp: 'b'.repeat(64), os: 'windows', token: 't' },
  { addr: '192.168.1.40:47900', name: 'Studio iMac', fp: 'c'.repeat(64), os: 'macos', token: 't' },
];

// A small painted landscape so the artwork path renders without a network.
const ART =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF9A62"/><stop offset="1" stop-color="#7B3FA0"/></linearGradient></defs><rect width="480" height="270" fill="url(#s)"/><circle cx="330" cy="120" r="46" fill="#FFE3A3"/><path d="M0 210 L90 150 L170 200 L260 130 L360 205 L480 150 L480 270 L0 270Z" fill="#3A1F5C"/><path d="M0 240 L120 200 L230 236 L340 196 L480 232 L480 270 L0 270Z" fill="#24123D"/></svg>`,
  );

const now = Date.now();
const NETFLIX: SessionState = {
  id: 'ext:12',
  source: 'browser',
  app: 'Google Chrome',
  site: 'netflix',
  title: 'The Night Shift',
  subtitle: 'S2:E4 · Lights Out',
  pos_ms: 754_000,
  dur_ms: 2_940_000,
  playing: true,
  at: now,
  caps: ['play_pause', 'seek', 'skip_intro', 'next_episode', 'subtitles', 'fullscreen'],
};
const YOUTUBE: SessionState = {
  id: 'ext:31',
  source: 'browser',
  app: 'Google Chrome',
  site: 'youtube',
  title: 'Building a tiny synth from scratch',
  subtitle: 'Synth Lab · 1.2M views',
  artwork: ART,
  pos_ms: 412_000,
  dur_ms: 1_265_000,
  playing: false,
  at: now,
  caps: ['play_pause', 'seek', 'next', 'prev', 'subtitles', 'fullscreen'],
};
const MUSIC: SessionState = {
  id: 'os:spotify',
  source: 'os',
  app: 'Spotify',
  site: 'spotify',
  title: 'Slow Morning',
  subtitle: 'Lo-fi Study Beats',
  pos_ms: 61_000,
  dur_ms: 184_000,
  playing: false,
  at: now,
  caps: ['play_pause', 'seek', 'next', 'prev'],
};

const noop = () => {};
const resolved = async () => {};

export function MockConnectionProvider({ screen, children }: { screen: DemoScreen; children: ReactNode }) {
  const value = useMemo<Connection>(() => {
    const status: Status = screen === 'welcome' ? 'unpaired' : screen === 'offline' ? 'offline' : 'connected';
    const sessions =
      screen === 'remote-youtube' ? [YOUTUBE, MUSIC] : screen === 'idle' || status !== 'connected' ? [] : [NETFLIX];
    return {
      status,
      computer: status === 'unpaired' ? null : COMPUTERS[0],
      computers: status === 'unpaired' ? [] : COMPUTERS,
      sessions,
      error: null,
      volume: { level: 62, muted: false },
      extension: { connected: true, browser: 'Google Chrome' },
      sleep: null,
      features: ['volume', 'sleep', 'open', 'trackpad'],
      online: { [COMPUTERS[1].fp]: true, [COMPUTERS[2].fp]: false },
      pending: screen === 'match' ? { addr: COMPUTERS[0].addr, name: 'MacBook Air', pin: '482193', fp: FP_MAC, error: null } : null,
      send: noop,
      pair: resolved,
      pairManual: noop,
      confirmPair: async () => false,
      cancelPair: noop,
      connectTo: resolved,
      reconnect: noop,
      disconnect: resolved,
      forget: resolved,
    };
  }, [screen]);
  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}
