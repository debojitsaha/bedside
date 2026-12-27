// What the remote's buttons and gestures send, for the session on screen.
// Play/pause, jumps, seeks, the subtitles and fullscreen toggles, speed and the
// audio track show at once (an optimistic change the next state frame
// confirms), so a slow computer never looks like an ignored tap that invites a
// second one.
import { useMemo, useRef } from 'react';

import { positionNow, type MediaAction, type SessionState } from '@bedside/protocol';
import { useConnection } from './connectionContext';
import { useSettings } from './settings';

export type Extra = { pos_ms?: number; delta_ms?: number; value?: number | string };

/**
 * What a command will do to the session, shown before the computer confirms
 * it. Shared by the remote's buttons and the lock screen / shortcut actions,
 * so a tap anywhere flips the UI and the lock screen at once. null: nothing to
 * guess (an unknown toggle state stays neutral).
 */
export function predict(s: SessionState, action: MediaAction, extra: Extra = {}, now = Date.now()): Partial<SessionState> | null {
  const pos = positionNow(s, now);
  const clamp = (ms: number) => Math.max(0, s.dur_ms > 0 ? Math.min(ms, s.dur_ms) : ms);
  switch (action) {
    case 'play_pause':
    case 'play':
    case 'pause': {
      const playing = action === 'play_pause' ? !s.playing : action === 'play';
      return { playing, pos_ms: pos, at: now };
    }
    case 'seek_by':
      return extra.delta_ms ? { pos_ms: clamp(pos + extra.delta_ms), at: now } : null;
    case 'seek_to':
      return extra.pos_ms != null ? { pos_ms: clamp(extra.pos_ms), at: now } : null;
    case 'toggle_subtitles':
      // Unknown (older extension): stays neutral rather than guessing.
      return s.subtitles != null ? { subtitles: !s.subtitles } : null;
    case 'fullscreen':
      return s.fullscreen != null ? { fullscreen: !s.fullscreen } : null;
    case 'set_speed':
      return typeof extra.value === 'number' ? { speed: extra.value } : null;
    case 'set_audio':
      return s.audio_tracks?.some((t) => t.id === extra.value)
        ? { audio_tracks: s.audio_tracks.map((t) => ({ ...t, active: t.id === extra.value })) }
        : null;
    default:
      return null;
  }
}

export function useRemote(session: SessionState | undefined) {
  const { send, optimistic } = useConnection();
  const { jump } = useSettings();
  // Held buttons (±jump repeat) keep the closure from their first press; the
  // ref gives them the session as it is now, optimistic changes included.
  const latest = useRef(session);
  latest.current = session;
  return useMemo(() => {
    const media = (action: MediaAction, extra: Extra = {}) => {
      const s = latest.current;
      if (!s) return;
      const patch = predict(s, action, extra);
      if (patch) optimistic(s.id, patch);
      send({ t: 'media', session: s.id, action, ...extra });
    };
    return {
      media,
      jumpMs: jump * 1000,
      /** ±jump; direction 1 = forward. */
      seekBy: (direction: 1 | -1) => media('seek_by', { delta_ms: direction * jump * 1000 }),
      /** Play/pause the session, or the system's media key when nothing is listed. */
      toggle: () => (latest.current ? media('play_pause') : send({ t: 'key', k: 'play_pause' })),
    };
  }, [send, optimistic, jump]);
}
