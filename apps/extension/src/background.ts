// Background worker: keeps the Native Messaging port to the bedside agent,
// forwards tab state up and commands down. An open port keeps the worker
// alive; if the agent isn't running we retry every few seconds.
import type { AgentToExtension, SessionState } from '@bedside/protocol';

const HOST = 'com.bedside.agent';
const tabs = new Map<number, Omit<SessionState, 'id'>>();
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
  port?.postMessage({ t: 'sessions', sessions });
}

async function handle(msg: AgentToExtension) {
  if (msg.t !== 'media') return;
  const tabId = Number(msg.session);
  if (!tabs.has(tabId)) return;
  const res = await chrome.tabs.sendMessage(tabId, msg).catch(() => null);
  // Netflix: seek through its own player in the page's world.
  if (res?.seekInPage && msg.pos_ms != null) {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      args: [msg.pos_ms],
      func: (ms: number) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vp = (window as any).netflix?.appContext?.state?.playerApp?.getAPI?.().videoPlayer;
        const id = vp?.getAllPlayerSessionIds?.()[0];
        vp?.getVideoPlayerBySessionId?.(id)?.seek(ms);
      },
    });
  }
}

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
