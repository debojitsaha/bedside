// Runs in each streaming tab. Tracks the main <video>, reports its state to
// the background worker, and carries out commands from the phone.
import type { MediaAction, SessionState } from '@bedside/protocol';
import { findButton, siteFor } from './sites';

const site = siteFor(location.hostname);
let video: HTMLVideoElement | null = null;
let last = '';
/** Netflix only shows the title while its controls are up, so remember it per page. */
let pageTitle = { path: '', text: '' };

function titleFromPage(): string {
  if (!site?.titleSelector) return '';
  const el = document.querySelector(site.titleSelector);
  const text = el ? [...el.querySelectorAll('h4, span')].map((e) => e.textContent?.trim()).filter(Boolean).join(' · ') || el.textContent?.trim() || '' : '';
  if (text) pageTitle = { path: location.pathname, text };
  return pageTitle.path === location.pathname ? pageTitle.text : '';
}

/** The video that matters: the largest one, preferring one that plays. */
function pickVideo(): HTMLVideoElement | null {
  const all = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0);
  all.sort((a, b) => Number(!b.paused) - Number(!a.paused) || b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
  return all[0] ?? null;
}

function artwork(): string | undefined {
  const art = navigator.mediaSession?.metadata?.artwork ?? [];
  const best = [...art].sort((a, b) => parseInt(b.sizes ?? '0') - parseInt(a.sizes ?? '0'))[0];
  return best?.src?.startsWith('https:') ? best.src : undefined;
}

function snapshot(): Omit<SessionState, 'id'> | null {
  const v = video;
  if (!v || !site) return null;
  const meta = navigator.mediaSession?.metadata;
  const title = titleFromPage() || meta?.title || document.title.replace(/\s*[-|]\s*(Netflix|YouTube|Prime Video|JioHotstar).*$/i, '');
  const caps = ['play_pause', 'seek'];
  // Only while the site shows its skip button: once skipped, the phone hides it.
  if (findButton(site, 'skipIntro')) caps.push('skip_intro');
  if (findButton(site, 'nextEpisode') || site.nextEpisode) caps.push('next_episode', 'next');
  if (site.subtitles || site.subtitlesInPage) caps.push('subtitles');
  caps.push('fullscreen');
  return {
    source: 'browser',
    app: site.name,
    title: title || site.name,
    subtitle: meta?.artist || undefined,
    artwork: artwork(),
    pos_ms: Math.round(v.currentTime * 1000),
    dur_ms: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0,
    playing: !v.paused && !v.ended,
    at: Date.now(),
    caps,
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

const EVENTS = ['play', 'pause', 'seeked', 'durationchange', 'loadedmetadata', 'ratechange', 'ended', 'emptied'];
function watch(v: HTMLVideoElement | null) {
  if (v === video) return;
  for (const e of EVENTS) video?.removeEventListener(e, onEvent);
  video = v;
  for (const e of EVENTS) video?.addEventListener(e, onEvent);
  report(true);
}
function onEvent() {
  report(true);
}

// Players swap <video> elements between episodes and ads.
setInterval(() => {
  watch(pickVideo());
  report();
}, 1000);

function click(what: 'skipIntro' | 'nextEpisode' | 'subtitles'): boolean {
  const el = findButton(site, what);
  el?.click();
  return !!el;
}

chrome.runtime.onMessage.addListener((msg: { t: string; action: MediaAction; pos_ms?: number | null }, _sender, reply) => {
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
    default:
      ok = false;
  }
  setTimeout(() => report(true), 300);
  reply({ ok });
});
