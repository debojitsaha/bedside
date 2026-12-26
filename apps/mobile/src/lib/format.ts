/** 83000 -> "1:23"; 3723000 -> "1:02:03". */
export function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const SITES: Record<string, string> = {
  netflix: 'Netflix',
  youtube: 'YouTube',
  prime: 'Prime Video',
  hotstar: 'Hotstar',
  disney: 'Disney+',
  spotify: 'Spotify',
};

/** Badge label for a session: its site's name, else the app name. */
export function siteLabel(site: string | undefined, app: string): string {
  return (site && SITES[site]) ?? app;
}

/** Sites whose player has no meaningful prev/next (episodes use Next episode instead). */
export function isEpisodic(site: string | undefined): boolean {
  return site === 'netflix' || site === 'prime' || site === 'hotstar' || site === 'disney';
}
