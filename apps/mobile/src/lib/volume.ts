// The computer's volume as the remote drives it: one controller shared by the
// touch area's swipes, the volume buttons and the slider.
//
// - The level shows at once (a shared value, so a drag never re-renders the remote).
// - With the agent's volume feature, steps and drags become `volume set` with
//   the new level, at most 8 a second plus the final value on release; a slow
//   computer gets the latest level, never a backlog of steps.
// - Without it, the old media keys go out, one per step, no faster than 8 a second.
// - The computer's own reports move the bar again once the user lets go and
//   the computer has caught up with what was sent.
import { useEffect, useMemo, useRef } from 'react';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useConnection, useVolumeStore } from './connection';

/** At most one message per this many ms (8 a second). */
const SEND_MS = 125;
/** One press of the volume keys on the computer: 1/16 of the range. */
export const VOLUME_STEP = 6.25;
/** Right after a touch, the computer's reports are older than what the user sees. */
const QUIET_MS = 300;
/** For this long after a touch, only a report of the level last sent moves the bar. */
const SETTLE_MS = 1500;

export interface VolumeControl {
  /** The level shown, 0..100, on the UI thread. */
  level: SharedValue<number>;
  /** The agent takes a level (feature `volume`); without it there's no slider. */
  canSet: boolean;
  /** One step, from a button or a swipe. */
  step: (up: boolean) => void;
  /** A level from the slider; `final` on release sends it now. */
  setLevel: (level: number, final?: boolean) => void;
  mute: () => void;
}

export function useVolumeControl(): VolumeControl {
  const { send, features } = useConnection();
  const store = useVolumeStore();
  const canSet = features.includes('volume');
  const level = useSharedValue(store.get()?.level ?? 0);
  const r = useRef({
    send,
    canSet,
    known: store.get() != null,
    /** JS-side copy of the level shown. */
    current: store.get()?.level ?? 0,
    touchedAt: 0,
    lastSentAt: 0,
    sentLevel: -1,
    pending: null as number | null,
    timer: null as ReturnType<typeof setTimeout> | null,
    keySteps: 0,
    keyTimer: null as ReturnType<typeof setTimeout> | null,
  });
  r.current.send = send;
  r.current.canSet = canSet;

  // Follow the computer's reports, except while the user is changing it.
  useEffect(() => {
    const apply = (animate: boolean) => {
      const st = r.current;
      const v = store.get();
      if (!v) {
        st.known = false;
        return;
      }
      // The first report after connecting lands as is: no sweep up from 0.
      const first = !st.known;
      st.known = true;
      const since = Date.now() - st.touchedAt;
      if (!first && (st.pending != null || since < QUIET_MS)) return;
      if (!first && since < SETTLE_MS && st.sentLevel >= 0 && Math.abs(v.level - st.sentLevel) > 1) return;
      st.current = v.level;
      level.value = animate && !first ? withTiming(v.level, { duration: 180 }) : v.level;
    };
    apply(false);
    return store.subscribe(() => apply(true));
  }, [store, level]);

  useEffect(
    () => () => {
      const st = r.current;
      if (st.timer) clearTimeout(st.timer);
      if (st.keyTimer) clearTimeout(st.keyTimer);
    },
    [],
  );

  return useMemo(() => {
    const flush = () => {
      const st = r.current;
      st.timer = null;
      if (st.pending == null) return;
      const l = Math.round(st.pending);
      st.pending = null;
      const now = Date.now();
      if (l === st.sentLevel && now - st.lastSentAt < 1000) return;
      st.lastSentAt = now;
      st.sentLevel = l;
      st.send({ t: 'volume', action: 'set', level: l });
    };

    const setLevel = (raw: number, final = false) => {
      const st = r.current;
      const l = Math.min(100, Math.max(0, raw));
      st.touchedAt = Date.now();
      st.current = l;
      st.pending = l;
      level.value = l;
      const wait = SEND_MS - (Date.now() - st.lastSentAt);
      if (final || wait <= 0) {
        if (st.timer) clearTimeout(st.timer);
        flush();
      } else {
        st.timer ??= setTimeout(flush, wait);
      }
    };

    const drainKeys = () => {
      const st = r.current;
      if (st.keyTimer || st.keySteps === 0) return;
      const up = st.keySteps > 0;
      st.keySteps += up ? -1 : 1;
      st.send(st.canSet ? { t: 'volume', action: up ? 'up' : 'down' } : { t: 'key', k: up ? 'volume_up' : 'volume_down' });
      st.keyTimer = setTimeout(() => {
        st.keyTimer = null;
        drainKeys();
      }, SEND_MS);
    };

    const step = (up: boolean) => {
      const st = r.current;
      if (st.canSet && st.known) return setLevel(st.current + (up ? VOLUME_STEP : -VOLUME_STEP));
      st.keySteps += up ? 1 : -1;
      drainKeys();
    };

    const mute = () => {
      const st = r.current;
      st.send(st.canSet ? { t: 'volume', action: 'mute' } : { t: 'key', k: 'mute' });
    };

    return { level, canSet, step, setLevel, mute };
  }, [level, canSet]);
}
