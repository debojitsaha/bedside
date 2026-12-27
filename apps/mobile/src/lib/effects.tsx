// Work that runs alongside the connection, with no screen of its own:
// - shortcut actions from deep links (bedside://do/…), quick actions, widgets,
//   Siri Shortcuts and the watch: connect if needed, wait, then send;
// - lock screen / notification controls and the phone's volume buttons;
// - the last title seen playing, for the home-screen widgets.
import * as QuickActions from 'expo-quick-actions';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { hasCap, positionNow, type ClientMsg, type MediaAction, type SessionState } from '@bedside/protocol';
import { BedsideNative, type NowPlaying } from '../../modules/bedside-native';
import { syncWidgets } from '../widgets/sync';
import { useConnection, type Connection } from './connectionContext';
import {
  DEEP_ACTIONS,
  deepLink,
  onDeepAction,
  peekDeepAction,
  queueDeepAction,
  requestSwitch,
  takeDeepAction,
  type DeepAction,
} from './deepActions';
import { goHome } from './nav';
import { predict, type Extra } from './remote';
import { useSettings } from './settings';
import { loadLastPlaying, saveLastPlaying } from './storage';

/** The session shortcuts and the lock screen act on: the first one playing, else the first. */
export function activeSession(sessions: SessionState[]): SessionState | undefined {
  return sessions.find((s) => s.playing) ?? sessions[0];
}

/** How long a shortcut waits for the computer before it's dropped. */
const ACTION_TIMEOUT_MS = 15000;
/** After connecting, how long to wait for the first state frame (it says what's playing). */
const SYNC_WAIT_MS = 1500;

const QUICK_ACTIONS: { id: DeepAction; title: string; symbol: string }[] = [
  { id: 'play_pause', title: 'Play/Pause', symbol: 'playpause.fill' },
  { id: 'skip_intro', title: 'Skip intro', symbol: 'forward.fill' },
  { id: 'sleep30', title: 'Sleep 30 min', symbol: 'moon.zzz.fill' },
  { id: 'switch', title: 'Switch computer', symbol: 'laptopcomputer' },
];

/**
 * Sends a command for a session, showing its effect at once like the remote's
 * buttons do: the lock screen flips with the tap, and if the computer never
 * agrees the change expires and the lock screen goes back to the real state.
 */
function media(conn: Connection, s: SessionState, action: MediaAction, extra: Extra = {}) {
  const patch = predict(s, action, extra);
  if (patch) conn.optimistic(s.id, patch);
  conn.send({ t: 'media', session: s.id, action, ...extra });
}

function volume(conn: Connection, action: 'up' | 'down' | 'mute') {
  const key = { up: 'volume_up', down: 'volume_down', mute: 'mute' }[action];
  conn.send(conn.features.includes('volume') ? { t: 'volume', action } : ({ t: 'key', k: key } as ClientMsg));
}

function runAction(conn: Connection, a: DeepAction, jumpMs: number) {
  const s = activeSession(conn.sessions);
  switch (a) {
    case 'play_pause':
      return s ? media(conn, s, 'play_pause') : conn.send({ t: 'key', k: 'play_pause' });
    case 'next':
      if (s && hasCap(s, 'next_episode')) return media(conn, s, 'next_episode');
      if (s && hasCap(s, 'next')) return media(conn, s, 'next');
      return conn.send({ t: 'key', k: 'next_track' });
    case 'prev':
      if (s && hasCap(s, 'prev')) return media(conn, s, 'prev');
      return conn.send({ t: 'key', k: 'prev_track' });
    case 'skip_intro':
      return s ? media(conn, s, 'skip_intro') : undefined;
    case 'fwd':
    case 'back':
      return s ? media(conn, s, 'seek_by', { delta_ms: (a === 'fwd' ? 1 : -1) * jumpMs }) : undefined;
    case 'sleep30':
      return conn.features.includes('sleep') ? conn.send({ t: 'sleep', minutes: 30 }) : undefined;
    case 'mute':
      return volume(conn, 'mute');
    case 'volume_up':
    case 'volume_down':
      return volume(conn, a === 'volume_up' ? 'up' : 'down');
    case 'switch':
      return requestSwitch();
  }
}

function useDeepActions(conn: Connection) {
  const { jump } = useSettings();
  const [, bump] = useState(0);
  const since = useRef<number | null>(null);
  const connectedAt = useRef<number | null>(null);
  const kicked = useRef(false);

  useEffect(() => onDeepAction(() => bump((n) => n + 1)), []);

  // Home-screen quick actions: the same actions, by id.
  useEffect(() => {
    QuickActions.setItems(
      QUICK_ACTIONS.map((q) => ({
        id: q.id,
        title: q.title,
        icon: Platform.OS === 'ios' ? `symbol:${q.symbol}` : undefined,
        params: { href: deepLink(q.id) },
      })),
    ).catch(() => {});
    const take = (item: QuickActions.Action | null | undefined, cold: boolean) => {
      const a = item?.id as DeepAction | undefined;
      if (!a || !DEEP_ACTIONS.includes(a)) return;
      if (!cold) {
        try {
          goHome();
        } catch {
          // The navigator isn't ready yet; the app opens on the remote anyway.
        }
      }
      queueDeepAction(a);
    };
    take(QuickActions.initial, true);
    const sub = QuickActions.addListener((item) => take(item, false));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    connectedAt.current = conn.status === 'connected' ? (connectedAt.current ?? Date.now()) : null;
  }, [conn.status]);

  useEffect(() => {
    const a = peekDeepAction();
    if (!a) {
      since.current = null;
      kicked.current = false;
      return;
    }
    const now = Date.now();
    since.current ??= now;
    const drop = () => {
      takeDeepAction();
      since.current = null;
      kicked.current = false;
    };
    if (conn.status === 'unpaired' || conn.status === 'unsupported') return drop();
    if (a === 'switch') {
      drop();
      return requestSwitch();
    }
    if (now - since.current > ACTION_TIMEOUT_MS) return drop();
    if (conn.status === 'idle') {
      if (!conn.resume()) drop();
    } else if (conn.status === 'offline' && !kicked.current) {
      kicked.current = true;
      conn.reconnect();
    } else if (conn.status === 'connected') {
      const waited = now - (connectedAt.current ?? now);
      if (conn.synced || waited >= SYNC_WAIT_MS) {
        drop();
        runAction(conn, a, jump * 1000);
        return;
      }
      const t = setTimeout(() => bump((n) => n + 1), SYNC_WAIT_MS - waited + 10);
      return () => clearTimeout(t);
    }
    // Look again before the deadline even if nothing changes.
    const t = setTimeout(() => bump((n) => n + 1), 1000);
    return () => clearTimeout(t);
  });
}

function useForeground() {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * Turns a native feature on only while the app is in the foreground (Android
 * may not start a foreground service from the background), and off as soon as
 * it's no longer wanted.
 */
function useNativeSwitch(want: boolean, foreground: boolean, apply: (on: boolean) => void): boolean {
  const [on, setOn] = useState(false);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    if (want && !on && foreground) {
      applyRef.current(true);
      setOn(true);
    } else if (!want && on) {
      applyRef.current(false);
      setOn(false);
    }
  }, [want, on, foreground]);
  useEffect(() => () => applyRef.current(false), []);
  return on;
}

function nowPlayingOf(s: SessionState): NowPlaying {
  return {
    title: s.title,
    subtitle: s.subtitle,
    // Only web artwork: data: URLs can be large and the lock screen fetches the image itself.
    artworkUrl: s.artwork?.startsWith('https://') ? s.artwork : undefined,
    durationMs: s.dur_ms,
    positionMs: positionNow(s),
    playing: s.playing,
  };
}

function useLockScreen(conn: Connection) {
  const { lockControls, volumeButtons, jump } = useSettings();
  const foreground = useForeground();
  const chosen = !!conn.computer && BedsideNative.isAvailable;
  const controls = useNativeSwitch(lockControls && chosen, foreground, (on) => {
    if (!on) BedsideNative.clearNowPlaying();
    BedsideNative.setRemoteControlsEnabled(on);
  });
  const buttons = useNativeSwitch(volumeButtons && chosen, foreground, (on) => BedsideNative.setVolumeButtonsEnabled(on));
  const connRef = useRef(conn);
  connRef.current = conn;
  const jumpRef = useRef(jump);
  jumpRef.current = jump;

  // The socket has to stay up in the background for either to do anything.
  useEffect(() => conn.setKeepAlive(controls || buttons), [controls, buttons, conn.setKeepAlive]);

  // Now playing. A change of session, play state, title or artwork goes to the
  // lock screen at once; the position alone at most once a second (the lock
  // screen runs the clock itself from the rate). Nothing is pushed before this
  // connection's first state frame: until then the list is either empty (a
  // fresh connect) or what the last connection said (a quiet reconnect), and the
  // lock screen keeps what it shows rather than show something stale.
  const session = activeSession(conn.sessions);
  const synced = conn.synced;
  const pending = useRef<NowPlaying | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPush = useRef(0);
  const lastKey = useRef('');
  const lastShape = useRef('');
  useEffect(() => {
    const cancel = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    if (!controls) {
      cancel();
      lastKey.current = '';
      lastShape.current = '';
      return;
    }
    if (!synced) return;
    if (!session) {
      cancel();
      if (lastKey.current !== 'none') BedsideNative.clearNowPlaying();
      lastKey.current = 'none';
      lastShape.current = 'none';
      pending.current = null;
      return;
    }
    const info = nowPlayingOf(session);
    const { positionMs, ...rest } = info;
    const shape = JSON.stringify({ id: session.id, ...rest });
    const key = `${shape}@${Math.round(positionMs / 2000)}`;
    if (key === lastKey.current) return;
    lastKey.current = key;
    pending.current = info;
    const push = () => {
      timer.current = null;
      lastPush.current = Date.now();
      if (pending.current) BedsideNative.setNowPlaying(pending.current);
    };
    if (shape !== lastShape.current) {
      lastShape.current = shape;
      cancel();
      push();
      return;
    }
    if (timer.current) return;
    timer.current = setTimeout(push, Math.max(0, lastPush.current + 1000 - Date.now()));
  }, [controls, session, synced]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (!controls) return;
    const sub = BedsideNative.onRemoteCommand((e) => {
      const c = connRef.current;
      const s = activeSession(c.sessions);
      const ms = jumpRef.current * 1000;
      switch (e.command) {
        case 'play':
        case 'pause':
        case 'toggle':
          if (!s) return c.send({ t: 'key', k: 'play_pause' });
          return media(c, s, e.command === 'toggle' ? 'play_pause' : e.command);
        case 'skip_fwd':
          return s && media(c, s, 'seek_by', { delta_ms: ms });
        case 'skip_back':
          return s && media(c, s, 'seek_by', { delta_ms: -ms });
        case 'seek_to':
          return s && e.positionMs != null && media(c, s, 'seek_to', { pos_ms: e.positionMs });
        case 'next':
          return runAction(c, 'next', ms);
        case 'prev':
          return runAction(c, 'prev', ms);
      }
    });
    return () => sub.remove();
  }, [controls]);

  useEffect(() => {
    if (!buttons) return;
    const sub = BedsideNative.onVolumeButton((e) => volume(connRef.current, e.direction));
    return () => sub.remove();
  }, [buttons]);
}

/** Remembers the last title seen playing and hands it to the home-screen widgets. */
function useLastPlaying(conn: Connection) {
  const session = activeSession(conn.sessions);
  const title = session?.title;
  const subtitle = session?.subtitle;
  const saved = useRef<string | null>(null);
  useEffect(() => {
    loadLastPlaying().then((v) => {
      saved.current ??= v ? JSON.stringify(v) : '';
    });
  }, []);
  useEffect(() => {
    if (!title) return;
    const v = { title, subtitle };
    const key = JSON.stringify(v);
    if (key === saved.current) return;
    saved.current = key;
    saveLastPlaying(v).catch(() => {});
    syncWidgets(v);
  }, [title, subtitle]);
}

export function ConnectionEffects() {
  const conn = useConnection();
  useDeepActions(conn);
  useLockScreen(conn);
  useLastPlaying(conn);
  return null;
}
