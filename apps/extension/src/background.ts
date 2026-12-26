// Background worker: keeps the Native Messaging port to the bedside agent,
// forwards tab state up and commands down. An open port keeps the worker
// alive; if the agent isn't running we retry every few seconds.
import type { AgentToExtension, SessionState } from '@bedside/protocol';

const HOST = 'com.bedside.agent';
const tabs = new Map<number, Omit<SessionState, 'id'>>();

/** "Google Chrome", "Microsoft Edge", "Brave"…, so the agent can bring the browser to the front. */
const browser: string | undefined = (() => {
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
  // Netflix: seek and subtitles through its own player, in the page's world.
  if (res?.inPage === 'seek' && msg.pos_ms != null) {
    await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', args: [msg.pos_ms], func: netflixSeek });
  } else if (res?.inPage === 'subtitles') {
    await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: netflixToggleSubtitles });
  }
}

// These two run inside the Netflix page, so they can't use anything from this file.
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
/* eslint-enable @typescript-eslint/no-explicit-any */

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.t !== 'tab_state' || sender.tab?.id == null) return;
  if (msg.state) tabs.set(sender.tab.id, msg.state);
  else tabs.delete(sender.tab.id);
  push();
});

chrome.tabs.onRemoved.addListener((id) => {
  if (tabs.delete(id)) push();
});

connect();
