// Web-only screenshot mode: ?demo=<screen>&theme=<slug>&mode=dark|light&icons=material|lucide
// renders one screen with mock data and no socket. Native builds never see it.
import { Platform } from 'react-native';

export const DEMO_SCREENS = [
  'welcome',
  'scan',
  'type',
  'match',
  'guide',
  'remote-netflix',
  'remote-youtube',
  'idle',
  'switcher',
  'offline',
  'settings',
  'appearance',
  // Phase 2 and 3
  'sleep',
  'remote-extras',
  'speed',
  'audio',
  'upnext',
  'search',
  'trackpad',
  'nearby',
  // Motion: the connecting skeleton (shimmer frozen mid-sweep in screenshots).
  'loading',
  // The remote after the auto-dim timer ran out ("Tap to wake").
  'dimmed',
] as const;
export type DemoScreen = (typeof DEMO_SCREENS)[number];

export interface DemoParams {
  screen: DemoScreen;
  theme: string | null;
  mode: string | null;
  icons: string | null;
}

function read(): DemoParams | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  const screen = q.get('demo') as DemoScreen | null;
  if (!screen || !DEMO_SCREENS.includes(screen)) return null;
  return { screen, theme: q.get('theme'), mode: q.get('mode'), icons: q.get('icons') };
}

/** Read once at startup; null outside demo mode. */
export const demo: DemoParams | null = read();
