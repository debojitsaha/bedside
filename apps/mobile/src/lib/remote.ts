// What the remote's buttons and gestures send, for the session on screen.
import { useMemo } from 'react';

import type { MediaAction, SessionState } from '@bedside/protocol';
import { useConnection } from './connection';
import { useSettings } from './settings';

export function useRemote(session: SessionState | undefined) {
  const { send, features } = useConnection();
  const { jump } = useSettings();
  const hasVolume = features.includes('volume');
  return useMemo(() => {
    const media = (action: MediaAction, extra: { pos_ms?: number; delta_ms?: number } = {}) => {
      if (session) send({ t: 'media', session: session.id, action, ...extra });
    };
    return {
      media,
      jumpMs: jump * 1000,
      /** ±jump; direction 1 = forward. */
      seekBy: (direction: 1 | -1) => media('seek_by', { delta_ms: direction * jump * 1000 }),
      /** Play/pause the session, or the system's media key when nothing is listed. */
      toggle: () => (session ? media('play_pause') : send({ t: 'key', k: 'play_pause' })),
      /** System volume: the volume message on agents that support it, media keys otherwise. */
      volume: (up: boolean) =>
        hasVolume ? send({ t: 'volume', action: up ? 'up' : 'down' }) : send({ t: 'key', k: up ? 'volume_up' : 'volume_down' }),
    };
  }, [session, send, jump, hasVolume]);
}
