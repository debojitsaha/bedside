// Remote settings (haptics, jump length, auto-dim, lock screen controls,
// volume buttons), the home-screen icon switch and the once-only gesture
// guide flag, persisted together.
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { demo } from './demo';
import { loadSettings, saveSettings } from './storage';

export const JUMP_OPTIONS = [5, 10, 15, 30] as const;
export const DIM_OPTIONS = [0, 15, 30, 60] as const;

export interface SettingsValues {
  haptics: boolean;
  /** Seconds per jump: buttons, swipes and double-taps. */
  jump: (typeof JUMP_OPTIONS)[number];
  /** Seconds without a touch before the remote dims; 0 = never. */
  dim: (typeof DIM_OPTIONS)[number];
  /** The app icon follows the theme (iOS). */
  homeIcon: boolean;
  /** The alternate icon last applied, so it's only changed when it needs to be. */
  appIcon: string | null;
  guideSeen: boolean;
  /** Phone lock screen / notification controls for what plays on the computer. */
  lockControls: boolean;
  /** The phone's volume buttons change the computer's volume. */
  volumeButtons: boolean;
}

interface Settings extends SettingsValues {
  /** Saved settings have loaded. */
  ready: boolean;
  set: (patch: Partial<SettingsValues>) => void;
}

const DEFAULTS: SettingsValues = { haptics: true, jump: 10, dim: 30, homeIcon: false, appIcon: null, guideSeen: false, lockControls: false, volumeButtons: false };

function parse(v: Record<string, unknown>): SettingsValues {
  const pick = <T,>(opts: readonly T[], x: unknown, d: T) => (opts.includes(x as T) ? (x as T) : d);
  return {
    haptics: typeof v.haptics === 'boolean' ? v.haptics : DEFAULTS.haptics,
    jump: pick(JUMP_OPTIONS, v.jump, DEFAULTS.jump),
    dim: pick(DIM_OPTIONS, v.dim, DEFAULTS.dim),
    homeIcon: typeof v.homeIcon === 'boolean' ? v.homeIcon : DEFAULTS.homeIcon,
    appIcon: typeof v.appIcon === 'string' ? v.appIcon : null,
    guideSeen: typeof v.guideSeen === 'boolean' ? v.guideSeen : DEFAULTS.guideSeen,
    lockControls: typeof v.lockControls === 'boolean' ? v.lockControls : DEFAULTS.lockControls,
    volumeButtons: typeof v.volumeButtons === 'boolean' ? v.volumeButtons : DEFAULTS.volumeButtons,
  };
}

const Ctx = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState<SettingsValues>(() =>
    demo ? { ...DEFAULTS, guideSeen: demo.screen !== 'guide', homeIcon: demo.screen === 'appearance', dim: 0 } : DEFAULTS,
  );
  const [ready, setReady] = useState(!!demo);

  useEffect(() => {
    if (demo) return;
    loadSettings().then((v) => {
      setValues(parse(v));
      setReady(true);
    });
  }, []);

  const set = useCallback((patch: Partial<SettingsValues>) => {
    setValues((prev) => {
      const next = { ...prev, ...patch };
      if (!demo) saveSettings(next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ ...values, ready, set }), [values, ready, set]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSettings outside SettingsProvider');
  return s;
}

/** Ticks closer together than this merge into one (fast swipes and drags). */
const TICK_GAP_MS = 40;
let lastTick = 0;

/** Haptic feedback that respects the Haptics setting. tick: buttons; thud: play/pause taps. */
export function useHaptics() {
  const { haptics } = useSettings();
  return useMemo(() => {
    const on = haptics && Platform.OS !== 'web';
    return {
      tick: () => {
        if (!on) return;
        const now = Date.now();
        if (now - lastTick < TICK_GAP_MS) return;
        lastTick = now;
        Haptics.selectionAsync().catch(() => {});
      },
      thud: () => {
        if (on) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      },
    };
  }, [haptics]);
}
