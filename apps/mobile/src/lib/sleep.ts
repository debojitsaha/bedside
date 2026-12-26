// The computer's sleep timer as the phone shows it: minutes left, counting
// down live from HostMsg sleep.ends_at.
import { useEffect, useState } from 'react';

import { useConnection } from './connectionContext';

export interface SleepLeft {
  running: boolean;
  /** Whole minutes left, rounded up; null when no timer runs. */
  minutes: number | null;
  /** Stops when the episode ends rather than at a set time. */
  endOfEpisode: boolean;
}

export function useSleepLeft(): SleepLeft {
  const { sleep } = useConnection();
  const endsAt = sleep?.ends_at ?? null;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (endsAt == null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [endsAt]);
  if (endsAt == null) return { running: false, minutes: null, endOfEpisode: false };
  return {
    running: true,
    minutes: Math.max(0, Math.ceil((endsAt - now) / 60000)),
    endOfEpisode: !!sleep?.end_of_episode,
  };
}

/** "12 min", "1 h 5 min". */
export function minutesLabel(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
