// Pure helpers: no DOM, no chrome.*, so they can be checked in plain Node.

/** YouTube video id from a watch, shorts, live, embed or youtu.be URL (absolute or relative). */
export function youtubeId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url, 'https://www.youtube.com');
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.pathname === '/watch' ? u.searchParams.get('v') : (/^\/(?:shorts|live|embed|v)\/([^/?#]+)/.exec(u.pathname)?.[1] ?? null);
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export function youtubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export interface EpisodeLabel {
  season?: number;
  episode: number;
  /** Episode name, when the text has one after the number. */
  name?: string;
  /** Text before the season/episode part, often the show's name. */
  before?: string;
}

const SEASON_EPISODE = /\bS(?:eason)?\s*(\d{1,3})\s*[\s:,.·|-]*\s*E(?:p(?:isode)?)?\.?\s*(\d{1,4})\b/i;
const EPISODE_ONLY = /\bEp(?:isode)?\.?\s*(\d{1,4})\b/i;

function clean(s: string): string | undefined {
  const t = s.replace(/^[\s:·|,."“”'‘’-]+|[\s:·|,."“”'‘’-]+$/g, '').replace(/\s+/g, ' ');
  return t || undefined;
}

/** "S1:E3 Pilot", "Season 1, Ep. 3 Pilot", "Season 1 Episode 3", "Episode 3: Pilot" → parts; null if none. */
export function parseEpisodeLabel(text: string | null | undefined): EpisodeLabel | null {
  if (!text) return null;
  const m = SEASON_EPISODE.exec(text) ?? EPISODE_ONLY.exec(text);
  if (!m) return null;
  const both = m.length > 2 && m[2] !== undefined;
  const out: EpisodeLabel = { episode: Number(both ? m[2] : m[1]) };
  if (both) out.season = Number(m[1]);
  const name = clean(text.slice(m.index + m[0].length));
  const before = clean(text.slice(0, m.index));
  if (name) out.name = name;
  if (before) out.before = before;
  return out;
}

/** "S1:E3 · Pilot", "S1:E3", "E3 · Pilot". */
export function formatEpisode(e: { season?: number; episode: number; name?: string }): string {
  const num = e.season != null ? `S${e.season}:E${e.episode}` : `E${e.episode}`;
  return e.name ? `${num} · ${e.name}` : num;
}

/** Short site id from a host name: known sites by name, others by their main label ("vimeo"). */
export function siteIdFromHost(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (/(^|\.)netflix\.com$/.test(h)) return 'netflix';
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(h)) return 'youtube';
  if (/(^|\.)primevideo\.com$|(^|\.)amazon\.[a-z.]+$/.test(h)) return 'prime';
  if (/(^|\.)(jio)?hotstar\.com$/.test(h)) return 'hotstar';
  const parts = h.replace(/^www\./, '').split('.').filter(Boolean);
  let label = parts[0] ?? '';
  if (parts.length >= 3 && parts[parts.length - 2].length <= 3) label = parts[parts.length - 3];
  else if (parts.length >= 2) label = parts[parts.length - 2];
  return label.replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'web';
}

/** Playback rate the phone may set: 0.25..4, two decimals; null if not a number. */
export function clampSpeed(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null;
  return Math.round(Math.min(4, Math.max(0.25, n)) * 100) / 100;
}

/** Only plain https URLs go to the phone (no data: or blob: payloads). */
export function httpsUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 2048) return undefined;
  try {
    return new URL(v).protocol === 'https:' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Collapse whitespace and cap length, for titles taken from a page. */
export function tidy(v: unknown, max = 120): string {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** What the page-world probe (background.ts pageProbe) reads from a site's player. */
export interface PageInfo {
  /** Audio languages, only when there is more than one. */
  audio?: { id: string; label: string; active: boolean }[];
  /** Netflix: whether a subtitle track (not "Off" or forced narrative) is on. */
  subtitles?: boolean;
  /** Netflix title metadata for the episode or film in the URL. */
  netflix?: {
    watchId: string;
    titleId: string;
    title?: string;
    boxart?: string;
    season?: number;
    episode?: number;
    epTitle?: string;
    next?: { id: string; title: string; season?: number; episode?: number; artwork?: string };
  };
}
