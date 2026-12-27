// Background worker: keeps the Native Messaging port to the bedside agent,
// forwards tab state up and commands down. An open port keeps the worker
// alive; if the agent isn't running we retry every few seconds.
import type { AgentToExtension, SessionState } from '@bedside/protocol';

const HOST = 'com.bedside.agent';
const tabs = new Map<number, Omit<SessionState, 'id'>>();

/** "Google Chrome", "Microsoft Edge", "Brave", "Firefox"…, so the agent can bring the browser to the front. */
const browser: string | undefined = (() => {
  // Firefox has no userAgentData.
  if (/Firefox\//.test(navigator.userAgent)) return 'Firefox';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const brands: { brand: string }[] = (navigator as any).userAgentData?.brands ?? [];
  const named = brands.map((b) => b.brand).filter((b) => !/not.?a.?brand|chromium/i.test(b));
  return named[0] ?? (brands.some((b) => /chromium/i.test(b.brand)) ? 'Chromium' : undefined);
})();
let port: chrome.runtime.Port | null = null;

function connect() {
  try {
    port = chrome.runtime.connectNative(HOST);
  } catch {
    port = null;
    setTimeout(connect, 5000);
    return;
  }
  chrome.storage.session.set({ connected: true });
  port.onMessage.addListener((msg: AgentToExtension) => handle(msg));
  port.onDisconnect.addListener(() => {
    port = null;
    chrome.storage.session.set({ connected: false, error: chrome.runtime.lastError?.message ?? '' });
    setTimeout(connect, 5000);
  });
  push();
}

function push() {
  const sessions: SessionState[] = [...tabs].map(([id, s]) => ({ ...s, id: String(id) }));
  chrome.storage.session.set({ sessions: sessions.map((s) => `${s.app}: ${s.title}`) });
  port?.postMessage({ t: 'sessions', sessions, browser });
}

async function handle(msg: AgentToExtension) {
  const tabId = Number(msg.session);
  if (!tabs.has(tabId)) return;
  if (msg.t === 'focus') {
    // Fullscreen comes next as a real F key press, which goes to the front window.
    const tab = await chrome.tabs.update(tabId, { active: true }).catch(() => null);
    if (tab?.windowId != null) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    return;
  }
  const res = await chrome.tabs.sendMessage(tabId, msg).catch(() => null);
  // Some actions go through the site's own player, in the page's world.
  const target = { tabId };
  const world = 'MAIN' as const;
  const done = () => null;
  switch (res?.inPage) {
    case 'seek':
      if (msg.pos_ms != null) await chrome.scripting.executeScript({ target, world, args: [msg.pos_ms], func: netflixSeek }).catch(done);
      break;
    case 'subtitles':
      await chrome.scripting.executeScript({ target, world, func: netflixToggleSubtitles }).catch(done);
      break;
    case 'speed':
      await chrome.scripting.executeScript({ target, world, args: [Number(res.value)], func: youtubeSetSpeed }).catch(done);
      break;
    case 'audio':
      await chrome.scripting.executeScript({ target, world, args: [String(res.site), String(msg.value ?? '')], func: pageSetAudio }).catch(done);
      break;
  }
  // Let the tab read the player again, so the phone sees the new track or speed.
  if (res?.inPage) chrome.tabs.sendMessage(tabId, { t: 'refresh' }).catch(() => {});
}

// The functions below run inside the site's page, so they can't use anything from this file.
/* eslint-disable @typescript-eslint/no-explicit-any */
function netflixSeek(ms: number) {
  const vp = (window as any).netflix?.appContext?.state?.playerApp?.getAPI?.().videoPlayer;
  const id = vp?.getAllPlayerSessionIds?.()[0];
  vp?.getVideoPlayerBySessionId?.(id)?.seek(ms);
}

function netflixToggleSubtitles() {
  const vp = (window as any).netflix?.appContext?.state?.playerApp?.getAPI?.().videoPlayer;
  const player = vp?.getVideoPlayerBySessionId?.(vp?.getAllPlayerSessionIds?.()[0]);
  if (!player) return;
  const tracks: any[] = player.getTimedTextTrackList?.() ?? [];
  const current = player.getTimedTextTrack?.();
  const off = tracks.find((t) => t.isNoneTrack);
  const w = window as any;
  if (current && !current.isNoneTrack) {
    // Remember the choice so the next toggle brings the same language back.
    w.__bedsideSubtitle = current.trackId;
    if (off) player.setTimedTextTrack(off);
    return;
  }
  const real = tracks.filter((t) => !t.isNoneTrack && !t.isForcedNarrative);
  const audio = player.getAudioTrack?.()?.bcp47?.split('-')[0];
  const pick =
    real.find((t) => t.trackId === w.__bedsideSubtitle) ??
    real.find((t) => t.bcp47?.startsWith('en')) ??
    real.find((t) => audio && t.bcp47?.startsWith(audio)) ??
    real[0];
  if (pick) player.setTimedTextTrack(pick);
}

/** YouTube: set the rate through its player so the speed menu agrees; off-menu rates go on the video. */
function youtubeSetSpeed(rate: number) {
  const p = document.getElementById('movie_player') as any;
  const rates: number[] = p?.getAvailablePlaybackRates?.() ?? [];
  if (p?.setPlaybackRate && (!rates.length || rates.includes(rate))) p.setPlaybackRate(rate);
  else {
    const v = document.querySelector('video');
    if (v) v.playbackRate = rate;
  }
}

function pageSetAudio(site: string, id: string) {
  try {
    if (site === 'netflix') {
      const vp = (window as any).netflix?.appContext?.state?.playerApp?.getAPI?.().videoPlayer;
      const player = vp?.getVideoPlayerBySessionId?.(vp?.getAllPlayerSessionIds?.()[0]);
      const t = (player?.getAudioTrackList?.() ?? []).find((t: any) => String(t?.trackId) === id);
      if (t) player.setAudioTrack(t);
    } else if (site === 'youtube') {
      const p = document.getElementById('movie_player') as any;
      const key = (t: any, i: number) => String(t?.id ?? t?.getLanguageInfo?.()?.getId?.() ?? i);
      const t = (p?.getAvailableAudioTracks?.() ?? []).find((t: any, i: number) => key(t, i) === id);
      if (t) p.setAudioTrack(t);
    }
  } catch {
    // The player changed shape; nothing to do.
  }
}

/** Reads what the content script can't see from its own world: audio tracks and Netflix metadata. */
function pageProbe(site: string) {
  const out: any = {};
  const https = (u: any) => (typeof u === 'string' && u.startsWith('https://') && u.length < 2048 ? u : undefined);
  const biggest = (list: any) =>
    Array.isArray(list)
      ? https([...list].filter((a) => https(a?.url)).sort((a, b) => (b.w ?? 0) - (a.w ?? 0))[0]?.url)
      : undefined;
  const text = (v: any) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : '');
  try {
    if (site === 'netflix') {
      const app = (window as any).netflix?.appContext?.state?.playerApp;
      const vp = app?.getAPI?.().videoPlayer;
      const player = vp?.getVideoPlayerBySessionId?.(vp?.getAllPlayerSessionIds?.()[0]);
      if (player?.getTimedTextTrack) {
        const tt = player.getTimedTextTrack();
        out.subtitles = !!tt && !tt.isNoneTrack && !tt.isForcedNarrative;
      }
      const list: any[] = player?.getAudioTrackList?.() ?? [];
      const cur = player?.getAudioTrack?.();
      if (list.length > 1) {
        out.audio = list.slice(0, 16).map((t) => ({
          id: String(t.trackId),
          label: text(t.displayName) || text(t.bcp47) || String(t.trackId),
          active: !!cur && t.trackId === cur.trackId,
        }));
      }
      const watchId = /\/watch\/(\d+)/.exec(location.pathname)?.[1];
      const all = app?.getState?.()?.videoPlayer?.videoMetadata ?? {};
      const entry = (watchId && all[watchId]) || Object.values(all)[0];
      const video = (entry as any)?._metadata?.video ?? (entry as any)?.getMetadata?.()?._metadata?.video;
      if (watchId && video) {
        const info: any = {
          watchId,
          titleId: String(video.id ?? watchId),
          title: text(video.title) || undefined,
          boxart: biggest(video.boxart) ?? biggest(video.artwork) ?? biggest(video.storyart),
        };
        const seasons: any[] = Array.isArray(video.seasons) ? video.seasons : [];
        const epId = (e: any) => String(e?.id ?? e?.episodeId ?? '');
        const current = String(video.currentEpisode ?? watchId);
        const flat = seasons.flatMap((s) => (Array.isArray(s?.episodes) ? s.episodes : []).map((e: any) => ({ s, e })));
        const i = flat.findIndex(({ e }) => epId(e) === watchId || epId(e) === current);
        if (i >= 0) {
          const { s, e } = flat[i];
          info.season = Number(s.seq) || undefined;
          info.episode = Number(e.seq) || undefined;
          info.epTitle = text(e.title) || undefined;
          const n = flat[i + 1];
          if (n && epId(n.e)) {
            info.next = {
              id: epId(n.e),
              title: text(n.e.title) || `Episode ${n.e.seq}`,
              season: Number(n.s.seq) || undefined,
              episode: Number(n.e.seq) || undefined,
              artwork: biggest(n.e.stills) ?? biggest(n.e.thumbs),
            };
          }
        }
        out.netflix = info;
      }
    } else if (site === 'youtube') {
      const p = document.getElementById('movie_player') as any;
      const tracks: any[] = p?.getAvailableAudioTracks?.() ?? [];
      if (tracks.length > 1) {
        const key = (t: any, i: number) => String(t?.id ?? t?.getLanguageInfo?.()?.getId?.() ?? i);
        const cur = p.getAudioTrack?.();
        const curKey = cur ? String(cur.id ?? cur.getLanguageInfo?.()?.getId?.() ?? '') : '';
        out.audio = tracks.slice(0, 16).map((t, i) => ({
          id: key(t, i),
          label: text(t?.getLanguageInfo?.()?.getName?.()) || text(t?.displayName) || text(t?.name) || key(t, i),
          active: key(t, i) === curKey,
        }));
      }
    }
  } catch {
    // Players change shape between releases; report what we have.
  }
  return out;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab?.id;
  if (msg?.t === 'probe' && tabId != null) {
    chrome.scripting
      .executeScript({ target: { tabId }, world: 'MAIN', args: [String(msg.site)], func: pageProbe })
      .then((r) => reply(r[0]?.result ?? {}), () => reply({}));
    return true;
  }
  if (msg?.t !== 'tab_state' || sender.tab?.id == null) return;
  if (msg.state) tabs.set(sender.tab.id, msg.state);
  else tabs.delete(sender.tab.id);
  push();
});

chrome.tabs.onRemoved.addListener((id) => {
  if (tabs.delete(id)) push();
});

connect();
