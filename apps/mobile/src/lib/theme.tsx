// Appearance: theme (15 palettes), mode (System / Light / Dark) and icon set.
// The palette reaches NativeWind as CSS variables set on <ThemeScope>, so
// every className color follows it; useTheme() gives raw hex for SVG,
// StatusBar and the like.
import { vars } from 'nativewind';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { Appearance, Platform, View, type ViewProps } from 'react-native';

import { demo } from './demo';
import { loadAppearance, saveAppearance } from './storage';
import { colorsFor, DEFAULT_THEME, isThemeName, themeFromSlug, triplet, type Colors, type Mode, type ThemeName } from './themes';

export type ModePref = 'system' | Mode;
export type IconSet = 'material' | 'lucide';

interface AppearancePrefs {
  theme: ThemeName;
  mode: ModePref;
  icons: IconSet;
}

export interface Theme extends AppearancePrefs {
  /** Saved preferences have loaded. */
  ready: boolean;
  /** The mode in effect, System resolved. */
  scheme: Mode;
  colors: Colors;
  setTheme: (t: ThemeName) => void;
  setMode: (m: ModePref) => void;
  setIcons: (i: IconSet) => void;
  /**
   * Set by ThemeTransitionProvider: runs a theme change as a radial reveal.
   * The provider uses it when the phone's own light / dark mode flips while
   * the app follows System.
   */
  transitionRef: MutableRefObject<((at: null, apply: () => void, nextBg?: string) => void) | null>;
}

const DEFAULTS: AppearancePrefs = { theme: DEFAULT_THEME, mode: 'system', icons: 'material' };

function parse(v: Record<string, unknown>): AppearancePrefs {
  return {
    theme: isThemeName(v.theme) ? v.theme : DEFAULTS.theme,
    mode: v.mode === 'light' || v.mode === 'dark' || v.mode === 'system' ? v.mode : DEFAULTS.mode,
    icons: v.icons === 'lucide' || v.icons === 'material' ? v.icons : DEFAULTS.icons,
  };
}

function demoPrefs(): AppearancePrefs | null {
  if (!demo) return null;
  return parse({ theme: themeFromSlug(demo.theme), mode: demo.mode ?? 'dark', icons: demo.icons });
}

const ThemeContext = createContext<Theme | null>(null);

function applyNativeScheme(mode: ModePref) {
  // Native pieces (alerts, keyboards) follow the app's mode.
  if (Platform.OS !== 'web') Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
}

const osScheme = (): Mode => (Appearance.getColorScheme() === 'light' ? 'light' : 'dark');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => demoPrefs() ?? DEFAULTS);
  const [ready, setReady] = useState(!!demo);
  // The phone's own mode. Kept here rather than read from useColorScheme so a
  // flip can be animated, and so going back to System picks up the real value
  // straight away (while Light or Dark is forced, the OS reports the forced one).
  const [system, setSystem] = useState<Mode>(osScheme);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const systemRef = useRef(system);
  systemRef.current = system;
  const transitionRef = useRef<Theme['transitionRef']['current']>(null);

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      const next: Mode = colorScheme === 'light' ? 'light' : 'dark';
      if (next === systemRef.current) return;
      const p = prefsRef.current;
      const run = transitionRef.current;
      if (p.mode === 'system' && run) run(null, () => setSystem(next), colorsFor(p.theme, next).bg);
      else setSystem(next);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (demo) return;
    loadAppearance().then((v) => {
      const p = parse(v);
      setPrefs(p);
      setReady(true);
      applyNativeScheme(p.mode);
      if (p.mode === 'system') setSystem(osScheme());
    });
  }, []);

  const update = useCallback((patch: Partial<AppearancePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (!demo) saveAppearance(next);
      return next;
    });
    if (patch.mode) {
      applyNativeScheme(patch.mode);
      if (patch.mode === 'system') setSystem(osScheme());
    }
  }, []);

  const value = useMemo<Theme>(() => {
    const scheme: Mode = prefs.mode === 'system' ? system : prefs.mode;
    return {
      ...prefs,
      ready,
      scheme,
      colors: colorsFor(prefs.theme, scheme),
      setTheme: (theme) => update({ theme }),
      setMode: (mode) => update({ mode }),
      setIcons: (icons) => update({ icons }),
      transitionRef,
    };
  }, [prefs, ready, system, update]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme outside ThemeProvider');
  return t;
}

/**
 * Sets the palette's CSS variables for everything inside. Used at the root and
 * again inside each Modal, because on web a Modal renders outside the root.
 */
export function ThemeScope({ style, ...props }: ViewProps) {
  const { colors } = useTheme();
  const cssVars = useMemo(
    () =>
      vars({
        '--bg': triplet(colors.bg),
        '--card': triplet(colors.card),
        '--fg': triplet(colors.fg),
        '--muted': triplet(colors.muted),
        '--line': triplet(colors.line),
        '--accent': triplet(colors.accent),
        '--on-accent': triplet(colors.onAccent),
      }),
    [colors],
  );
  return <View style={[cssVars, style]} {...props} />;
}
