// bedside://do/<action>: one list of shortcut actions shared by deep links,
// home-screen quick actions, widgets, Siri Shortcuts and the watch. Links only
// queue the action here; ConnectionEffects (lib/effects.tsx) runs it once the
// computer is connected.

export const DEEP_ACTIONS = [
  'play_pause',
  'next',
  'prev',
  'skip_intro',
  'fwd',
  'back',
  'sleep30',
  'mute',
  'volume_up',
  'volume_down',
  'switch',
] as const;
export type DeepAction = (typeof DEEP_ACTIONS)[number];

/** What each action does, for the Shortcuts and Siri list in Settings. */
export const DEEP_ACTION_LABELS: Record<DeepAction, string> = {
  play_pause: 'Play or pause',
  next: 'Next',
  prev: 'Previous',
  skip_intro: 'Skip intro',
  fwd: 'Jump forward',
  back: 'Jump back',
  sleep30: 'Sleep timer, 30 minutes',
  mute: 'Mute',
  volume_up: 'Volume up',
  volume_down: 'Volume down',
  switch: 'Switch computer',
};

export const deepLink = (a: DeepAction) => `bedside://do/${a}`;

/** "bedside://do/next", "/do/next" or "do/next" -> "next"; anything else -> null. */
export function parseDeepAction(url: string): DeepAction | null {
  const path = url.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '');
  const m = /^do\/([a-z0-9_]+)\/?(?:[?#].*)?$/i.exec(path);
  const a = m?.[1].toLowerCase();
  return a && (DEEP_ACTIONS as readonly string[]).includes(a) ? (a as DeepAction) : null;
}

type Listener = () => void;
let queued: DeepAction | null = null;
const listeners = new Set<Listener>();

/** Only the newest action is kept: two quick taps on a widget shouldn't replay an old one later. */
export function queueDeepAction(a: DeepAction) {
  queued = a;
  listeners.forEach((l) => l());
}

export function takeDeepAction(): DeepAction | null {
  const a = queued;
  queued = null;
  return a;
}

export function peekDeepAction(): DeepAction | null {
  return queued;
}

export function onDeepAction(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// "Switch computer" opens the Computers sheet on the remote. A request made
// before the remote is on screen (a cold start) waits for it.
const switchListeners = new Set<Listener>();
let switchPending = false;

export function requestSwitch() {
  if (switchListeners.size === 0) switchPending = true;
  switchListeners.forEach((l) => l());
}

export function onSwitchRequest(l: Listener): () => void {
  switchListeners.add(l);
  if (switchPending) {
    switchPending = false;
    setTimeout(l, 0);
  }
  return () => switchListeners.delete(l);
}
