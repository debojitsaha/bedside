// What the remote's buttons and gestures send, for the session on screen.
// Play/pause, jumps, seeks and the subtitles toggle show at once (an
// optimistic change the next state frame confirms), so a slow computer never
// looks like an ignored tap that invites a second one.
import { useMemo, useRef } from 'react';

import { positionNow, type MediaAction, type SessionState } from '@bedside/protocol';
import { useConnection } from './connection';
import { useSettings } from './settings';

type Extra = { pos_ms?: number; delta_ms?: number };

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
      const now = Date.now();
      const pos = positionNow(s, now);
      const clamp = (ms: number) => Math.max(0, s.dur_ms > 0 ? Math.min(ms, s.dur_ms) : ms);
      switch (action) {
        case 'play_pause':
        case 'play':
        case 'pause': {
          const playing = action === 'play_pause' ? !s.playing : action === 'play';
          optimistic(s.id, { playing, pos_ms: pos, at: now });
          break;
        }
        case 'seek_by':
          if (extra.delta_ms) optimistic(s.id, { pos_ms: clamp(pos + extra.delta_ms), at: now });
          break;
        case 'seek_to':
          if (extra.pos_ms != null) optimistic(s.id, { pos_ms: clamp(extra.pos_ms), at: now });
          break;
        case 'toggle_subtitles':
          // Unknown (older extension): stays neutral rather than guessing.
          if (s.subtitles != null) optimistic(s.id, { subtitles: !s.subtitles });
          break;
      }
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
