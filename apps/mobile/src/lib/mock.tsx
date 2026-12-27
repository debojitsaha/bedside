// Mock connection for the web screenshot mode (?demo=<screen>): fixed data, no socket.
import { useMemo, type ReactNode } from 'react';

import type { SessionState } from '@bedside/protocol';
import type { DiscoveredService } from '../../modules/bedside-native';
import { ConnectionContext, VolumeContext, type Connection, type Status, type VolumeState } from './connectionContext';
import type { DemoScreen } from './demo';
import type { Computer } from './storage';
import { createStore } from './store';

const FP_MAC = '7f3a91c24be0d8a1c6f05e2b9d7a3c4e1f0b8a6d5c3e2f1a0b9c8d7e6f5a4b3c';

const COMPUTERS: Computer[] = [
  { addr: '192.168.1.24:47900', name: 'MacBook Air', fp: FP_MAC, os: 'macos', token: 't', macs: ['a4:83:e7:12:9b:40'] },
  { addr: '192.168.1.31:47900', name: 'Living Room PC', fp: 'b'.repeat(64), os: 'windows', token: 't' },
  { addr: '192.168.1.40:47900', name: 'Studio iMac', fp: 'c'.repeat(64), os: 'macos', token: 't', macs: ['3c:22:fb:08:51:7e'] },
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
  subtitles: true,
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

// Small painted thumbnails for the Up next rows.
const thumb = (a: string, b: string) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="112" height="64" fill="url(#g)"/><circle cx="80" cy="24" r="10" fill="#fff" fill-opacity=".55"/><path d="M0 52 L30 34 L56 50 L84 30 L112 48 L112 64 L0 64Z" fill="#000" fill-opacity=".28"/></svg>`,
  );

/** YouTube with the Phase 3 caps: speed, audio tracks, up next. */
const YOUTUBE_EXTRAS: SessionState = {
  ...YOUTUBE,
  playing: true,
  caps: [...YOUTUBE.caps, 'speed', 'audio', 'up_next'],
  speed: 1.25,
  audio_tracks: [
    { id: 'en', label: 'English (original)', active: true },
    { id: 'hi', label: 'Hindi', active: false },
    { id: 'es', label: 'Spanish', active: false },
    { id: 'ja', label: 'Japanese', active: false },
  ],
  up_next: [
    { id: 'v1', title: 'Wiring the envelope generator', subtitle: 'Synth Lab · 18:42', artwork: thumb('#FF9A62', '#7B3FA0') },
    { id: 'v2', title: 'Filters explained in 10 minutes', subtitle: 'Synth Lab · 10:05', artwork: thumb('#4DB6D6', '#091747') },
    { id: 'v3', title: 'My first modular rack', subtitle: 'Patch Notes · 24:10', artwork: thumb('#8FD728', '#1F3D0D') },
    { id: 'v4', title: 'Recording synths at home', subtitle: 'Bedroom Studio · 15:31', artwork: thumb('#FF806A', '#351016') },
  ],
};

const NEARBY: DiscoveredService[] = [
  { name: 'Studio iMac', displayName: 'Studio iMac', host: '192.168.1.40', port: 47900, fp: 'c'.repeat(64), os: 'mac' },
  { name: 'DESKTOP-7Q2M', displayName: 'Bedroom PC', host: '192.168.1.52', port: 47900, fp: 'd'.repeat(64), os: 'windows' },
];

const EXTRAS_SCREENS: DemoScreen[] = ['remote-extras', 'speed', 'audio', 'upnext'];

const noop = () => {};
const resolved = async () => {};

export function MockConnectionProvider({ screen, children }: { screen: DemoScreen; children: ReactNode }) {
  const value = useMemo<Connection>(() => {
    const status: Status = screen === 'welcome' ? 'unpaired' : screen === 'offline' ? 'offline' : 'connected';
    const sessions = EXTRAS_SCREENS.includes(screen)
      ? [YOUTUBE_EXTRAS]
      : screen === 'remote-youtube'
        ? [YOUTUBE, MUSIC]
        : screen === 'idle' || screen === 'search' || status !== 'connected'
          ? []
          : [NETFLIX];
    return {
      status,
      computer: status === 'unpaired' ? null : COMPUTERS[0],
      computers: status === 'unpaired' ? [] : COMPUTERS,
      sessions,
      error: null,
      extension: { connected: true, browser: 'Google Chrome' },
      sleep: screen === 'remote-extras' ? { ends_at: Date.now() + 12 * 60_000 } : null,
      features: ['volume', 'sleep', 'open', 'trackpad'],
      online: { [COMPUTERS[1].fp]: true, [COMPUTERS[2].fp]: false },
      discovered: screen === 'nearby' ? NEARBY : [],
      startDiscovery: () => noop,
      synced: true,
      pending: screen === 'match' ? { addr: COMPUTERS[0].addr, name: 'MacBook Air', pin: '482193', fp: FP_MAC, error: null } : null,
      send: noop,
      optimistic: noop,
      pair: resolved,
      pairManual: noop,
      confirmPair: async () => false,
      cancelPair: noop,
      connectTo: resolved,
      reconnect: noop,
      disconnect: resolved,
      forget: resolved,
      resume: () => true,
      setKeepAlive: noop,
    };
  }, [screen]);
  const volume = useMemo(() => createStore<VolumeState | null>({ level: 62, muted: false }), []);
  return (
    <ConnectionContext.Provider value={value}>
      <VolumeContext.Provider value={volume}>{children}</VolumeContext.Provider>
    </ConnectionContext.Provider>
  );
}
