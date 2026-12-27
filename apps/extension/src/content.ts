// Runs in each streaming tab. Tracks the main <video>, reports its state to
// the background worker, and carries out commands from the phone.
import type { MediaAction, SessionState, UpNextItem } from '@bedside/protocol';
import { findButton, siteFor } from './sites';
import {
  clampSpeed,
  formatEpisode,
  httpsUrl,
  parseEpisodeLabel,
  siteIdFromHost,
  tidy,
  youtubeId,
  youtubeThumb,
  type PageInfo,
} from './sites/parse';

const site = siteFor(location.hostname);
const siteId = site?.id ?? siteIdFromHost(location.hostname);
let video: HTMLVideoElement | null = null;
let last = '';
/** Netflix only shows the title while its controls are up, so remember it per page. */
let pageTitle = { path: '', title: '', subtitle: '' };
/** What the page-world probe and the up-next scrape found for the current URL. */
let page: PageInfo = {};
let upNext: UpNextItem[] = [];
/** YouTube: where each up-next item goes (keeps the playlist). */
let upNextHrefs = new Map<string, string>();
let extrasFor = '';
/** Netflix box art by watch id and title id, so it lasts across episodes and before metadata loads. */
const boxart = new Map<string, string>();

const MAX_UP_NEXT = 8;

function netflixWatchId(): string | undefined {
  return /\/watch\/(\d+)/.exec(location.pathname)?.[1];
}

/** Netflix metadata, only when it is about the episode in the URL. */
function netflixInfo() {
  const nf = page.netflix;
  return nf && nf.watchId === netflixWatchId() ? nf : undefined;
}

function titleFromPage(): { title: string; subtitle: string } {
  if (!site?.titleSelector) return { title: '', subtitle: '' };
  const el = document.querySelector(site.titleSelector);
  if (el) {
    // Netflix: <h4>Show</h4><span>S1:E3</span><span>Episode name</span>. Prime: title and a line under it.
    const show = tidy(el.querySelector('h4')?.textContent);
    const spans = [...el.querySelectorAll('span')].map((e) => tidy(e.textContent)).filter(Boolean);
    const epText = site.episodeSelector ? tidy(document.querySelector(site.episodeSelector)?.textContent) : show ? spans.join(' ') : '';
    const title = show || tidy(el.textContent);
    const label = parseEpisodeLabel(epText);
    if (title) pageTitle = { path: location.pathname, title, subtitle: label ? formatEpisode(label) : epText };
  }
  return pageTitle.path === location.pathname ? pageTitle : { title: '', subtitle: '' };
}

function describe(): { title: string; subtitle?: string } {
  const nf = netflixInfo();
  if (nf?.title) {
    const subtitle = nf.episode != null ? formatEpisode({ season: nf.season, episode: nf.episode, name: nf.epTitle }) : undefined;
    return { title: nf.title, subtitle };
  }
  const fromPage = titleFromPage();
  if (fromPage.title) return { title: fromPage.title, subtitle: fromPage.subtitle || undefined };
  const meta = navigator.mediaSession?.metadata;
  let title = meta?.title || document.title.replace(/\s*[-|]\s*(Netflix|YouTube|Prime Video|JioHotstar|Hotstar).*$/i, '');
  let subtitle = meta?.artist || '';
  if (site?.episodic && !subtitle) {
    const ep = parseEpisodeLabel(title);
    if (ep?.before) {
      title = ep.before.replace(/^watch\s+/i, '');
      subtitle = formatEpisode(ep);
    }
  }
  return { title: tidy(title), subtitle: tidy(subtitle) || undefined };
}

/** The video that matters: the largest one, preferring one that plays. */
function pickVideo(): HTMLVideoElement | null {
  const all = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0);
  all.sort((a, b) => Number(!b.paused) - Number(!a.paused) || b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
  return all[0] ?? null;
}

function mediaSessionArt(): string | undefined {
  const art = navigator.mediaSession?.metadata?.artwork ?? [];
  const best = [...art].sort((a, b) => parseInt(b.sizes ?? '0') - parseInt(a.sizes ?? '0'))[0];
  return httpsUrl(best?.src);
}

function ogImage(): string | undefined {
  return httpsUrl(document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content);
}

/** Netflix's paused-player title card, when it shows one (best effort). */
function netflixTitleCard(): string | undefined {
  const img = document.querySelector<HTMLImageElement>(
    '[data-uia*="evidence"] img, [data-uia*="title-card"] img, [class*="evidence-overlay"] img',
  );
  return img && img.naturalWidth >= 120 ? httpsUrl(img.currentSrc || img.src) : undefined;
}

function artwork(): string | undefined {
  if (siteId === 'youtube') {
    const id = youtubeId(location.href);
    return id ? youtubeThumb(id) : mediaSessionArt();
  }
  if (siteId === 'netflix') {
    const watchId = netflixWatchId();
    const nf = netflixInfo();
    if (nf?.boxart) {
      boxart.set(nf.titleId, nf.boxart);
      boxart.set(nf.watchId, nf.boxart);
    }
    const known = (watchId && boxart.get(watchId)) || (nf && boxart.get(nf.titleId));
    if (known) return known;
    const found = mediaSessionArt() ?? netflixTitleCard() ?? ogImage();
    if (found && watchId) boxart.set(watchId, found);
    return found;
  }
  return mediaSessionArt() ?? ogImage();
}

/** Whether subtitles show, where the site lets us tell. Prime and Hotstar only have a menu button. */
function subtitlesOn(): boolean | undefined {
  if (siteId === 'netflix') return page.subtitles;
  if (siteId === 'youtube') {
    const pressed = document.querySelector('.ytp-subtitles-button')?.getAttribute('aria-pressed');
    return pressed == null ? undefined : pressed === 'true';
  }
  return undefined;
}

/**
 * Whether the player fills the screen. Netflix, YouTube, Prime and Hotstar all
 * go fullscreen through the page's Fullscreen API (on their player element),
 * so the document knows; the browser's own F11 / ⌃⌘F window fullscreen doesn't count.
 */
function fullscreenOn(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return !!(document.fullscreenElement ?? (document as any).webkitFullscreenElement);
}

function snapshot(): Omit<SessionState, 'id'> | null {
  const v = video;
  if (!v || !site) return null;
  const { title, subtitle } = describe();
  const caps = ['play_pause', 'seek'];
  // Only while the site shows its skip button: once skipped, the phone hides it.
  if (findButton(site, 'skipIntro')) caps.push('skip_intro');
  if (findButton(site, 'nextEpisode') || site.nextEpisode) caps.push('next_episode', 'next');
  if (site.subtitles || site.subtitlesInPage) caps.push('subtitles');
  caps.push('fullscreen', 'speed');
  const audio = page.audio && page.audio.length > 1 ? page.audio : undefined;
  if (audio) caps.push('audio');
  if (upNext.length) caps.push('up_next');
  const subtitles = subtitlesOn();
  return {
    source: 'browser',
    app: site.name,
    site: siteId,
    title: title || site.name,
    subtitle,
    artwork: artwork(),
    pos_ms: Math.round(v.currentTime * 1000),
    dur_ms: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0,
    playing: !v.paused && !v.ended,
    at: Date.now(),
    caps,
    speed: v.playbackRate,
    ...(audio && { audio_tracks: audio }),
    ...(upNext.length && { up_next: upNext }),
    ...(subtitles !== undefined && { subtitles }),
    fullscreen: fullscreenOn(),
  };
}

/** Send state when something other than the clock changed. */
function report(force = false) {
  const s = snapshot();
  const key = s ? JSON.stringify({ ...s, pos_ms: Math.round(s.pos_ms / 2000), at: 0 }) : 'none';
  if (!force && key === last) return;
  last = key;
  chrome.runtime.sendMessage({ t: 'tab_state', state: s }).catch(() => {});
}

const EVENTS = ['play', 'playing', 'pause', 'seeked', 'durationchange', 'loadedmetadata', 'ratechange', 'ended', 'emptied'];
function watch(v: HTMLVideoElement | null) {
  if (v === video) return;
  for (const e of EVENTS) video?.removeEventListener(e, onEvent);
  video = v;
  for (const e of EVENTS) video?.addEventListener(e, onEvent);
  report(true);
}
/** Events come in bursts (a seek fires pause, seeked, play): send once, right after. */
let eventTimer: ReturnType<typeof setTimeout> | undefined;
function onEvent() {
  clearTimeout(eventTimer);
  eventTimer = setTimeout(() => report(true), 50);
}

// Entering or leaving fullscreen (from the phone's F press or by hand) shows on the phone at once.
document.addEventListener('fullscreenchange', onEvent);
document.addEventListener('webkitfullscreenchange', onEvent);

// ---- Up next -------------------------------------------------------------

const YT_RELATED = ['#related', 'ytd-watch-next-secondary-results-renderer']
  .flatMap((p) => ['ytd-compact-video-renderer', 'yt-lockup-view-model'].map((i) => `${p} ${i}`))
  .join(', ');

function ytLink(el: Element): URL | null {
  const a = el.querySelector<HTMLAnchorElement>('a[href*="watch?v="], a[href*="/shorts/"]');
  try {
    return a ? new URL(a.href, location.origin) : null;
  } catch {
    return null;
  }
}

/** YouTube: the rest of the playlist, then the autoplay pick, then related videos. */
function youtubeUpNext(): [UpNextItem[], Map<string, string>] {
  const items: UpNextItem[] = [];
  const hrefs = new Map<string, string>();
  const current = youtubeId(location.href);
  const seen = new Set(current ? [current] : []);
  const add = (el: Element) => {
    const url = ytLink(el);
    // A Mix opens a generated playlist, not the video it shows.
    if (items.length >= MAX_UP_NEXT || !url || url.searchParams.has('start_radio')) return;
    const id = youtubeId(url.href);
    if (!id || seen.has(id)) return;
    const h3 = el.querySelector('h3');
    const title = tidy(el.querySelector('#video-title')?.textContent || h3?.getAttribute('title') || h3?.textContent);
    if (!title) return;
    seen.add(id);
    const channel = tidy(
      el.querySelector(
        'ytd-channel-name #text, #byline, .yt-content-metadata-view-model-wiz__metadata-text, .yt-content-metadata-view-model__metadata-text',
      )?.textContent,
      60,
    );
    const list = url.searchParams.get('list');
    hrefs.set(id, `/watch?v=${id}${list && /^[\w-]+$/.test(list) ? `&list=${list}` : ''}`);
    items.push({ id, title, ...(channel && { subtitle: channel }), artwork: youtubeThumb(id) });
  };
  const panel = [...document.querySelectorAll('ytd-playlist-panel-renderer')].find((p) =>
    p.querySelector('ytd-playlist-panel-video-renderer[selected]'),
  );
  if (panel) {
    const list = [...panel.querySelectorAll('ytd-playlist-panel-video-renderer')];
    list.slice(list.findIndex((e) => e.hasAttribute('selected')) + 1).forEach(add);
  }
  // The player's Next button points at what autoplay would pick.
  const nextId = youtubeId(document.querySelector<HTMLAnchorElement>('a.ytp-next-button')?.href ?? '');
  const related = [...document.querySelectorAll(YT_RELATED)];
  const isNext = (el: Element) => Number(!!nextId && youtubeId(ytLink(el)?.href ?? '') === nextId);
  related.sort((a, b) => isNext(b) - isNext(a)).forEach(add);
  return [items, hrefs];
}

function netflixUpNext(): UpNextItem[] {
  const next = netflixInfo()?.next;
  if (!next) return [];
  const subtitle = next.episode != null ? formatEpisode({ season: next.season, episode: next.episode }) : undefined;
  return [{ id: next.id, title: next.title, ...(subtitle && { subtitle }), ...(next.artwork && { artwork: next.artwork }) }];
}

/** Up next and the page-world probe change slowly, so they refresh every few seconds, not every tick. */
async function refreshExtras() {
  if (location.href !== extrasFor) {
    extrasFor = location.href;
    page = {};
    upNext = [];
    upNextHrefs = new Map();
  }
  if (!video || !site) return;
  try {
    if (siteId === 'youtube') [upNext, upNextHrefs] = youtubeUpNext();
  } catch {
    upNext = [];
  }
  if (site.probeInPage) {
    const href = location.href;
    const res = await chrome.runtime.sendMessage({ t: 'probe', site: siteId }).catch(() => null);
    if (res && typeof res === 'object' && location.href === href) page = res as PageInfo;
  }
  if (siteId === 'netflix') upNext = netflixUpNext();
  report();
}

function playItem(id: string): boolean {
  if (siteId === 'youtube') {
    if (!/^[\w-]{11}$/.test(id)) return false;
    // Clicking the page's own link keeps YouTube's in-page navigation; a new URL reloads the page.
    const link = [...document.querySelectorAll<HTMLAnchorElement>(
      'ytd-playlist-panel-video-renderer a[href*="watch?v="], #related a[href*="watch?v="], ytd-watch-next-secondary-results-renderer a[href*="watch?v="]',
    )].find((a) => youtubeId(a.href) === id);
    if (link) link.click();
    else location.assign(upNextHrefs.get(id) ?? `/watch?v=${id}`);
    return true;
  }
  if (siteId === 'netflix') {
    if (!/^\d+$/.test(id)) return false;
    const button =
      netflixInfo()?.next?.id === id
        ? document.querySelector<HTMLElement>('[data-uia="next-episode-seamless-button"], [data-uia="control-next"]')
        : null;
    if (button) button.click();
    else location.assign(`/watch/${id}`);
    return true;
  }
  return false;
}

// Players swap <video> elements between episodes and ads.
setInterval(() => {
  watch(pickVideo());
  report();
}, 1000);
setInterval(refreshExtras, 4000);

function click(what: 'skipIntro' | 'nextEpisode' | 'subtitles'): boolean {
  const el = findButton(site, what);
  el?.click();
  return !!el;
}

type Command = { t: string; action: MediaAction; pos_ms?: number | null; value?: number | string | null };

chrome.runtime.onMessage.addListener((msg: Command, _sender, reply) => {
  if (msg.t === 'refresh') {
    // A page-world action just ran: read the player again.
    setTimeout(refreshExtras, 150);
    return;
  }
  if (msg.t !== 'media') return;
  const v = video;
  let ok = true;
  switch (msg.action) {
    case 'play':
      v?.play();
      break;
    case 'pause':
      v?.pause();
      break;
    case 'play_pause':
      if (v) v.paused ? v.play() : v.pause();
      break;
    case 'seek_to':
      if (site?.seekInPage) {
        reply({ ok: false, inPage: 'seek' });
        return;
      }
      if (v && msg.pos_ms != null) v.currentTime = msg.pos_ms / 1000;
      break;
    case 'skip_intro':
      ok = click('skipIntro');
      break;
    case 'next':
    case 'next_episode':
      ok = click('nextEpisode');
      break;
    case 'toggle_subtitles':
      if (site?.subtitlesInPage) {
        reply({ ok: false, inPage: 'subtitles' });
        return;
      }
      ok = click('subtitles');
      break;
    case 'set_speed': {
      const rate = clampSpeed(msg.value);
      if (!v || rate == null) {
        ok = false;
        break;
      }
      if (site?.speedInPage) {
        reply({ ok: false, inPage: 'speed', value: rate });
        return;
      }
      v.playbackRate = rate;
      break;
    }
    case 'set_audio':
      if (site?.probeInPage && page.audio?.some((t) => t.id === String(msg.value))) {
        reply({ ok: false, inPage: 'audio', site: siteId });
        return;
      }
      ok = false;
      break;
    case 'play_item':
      ok = playItem(String(msg.value ?? ''));
      break;
    default:
      ok = false;
  }
  // Player events report play, pause and seeks; this catches clicked buttons.
  setTimeout(() => report(true), 150);
  reply({ ok });
});
