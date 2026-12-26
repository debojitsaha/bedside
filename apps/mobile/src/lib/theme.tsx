// System / Light / Dark. "System" follows iOS; the other two override it
// app-wide through Appearance, so native pieces (alerts, keyboards) match.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { loadTheme, saveTheme, type ThemePref } from './storage';

export interface Palette {
  bg: string;
  card: string;
  text: string;
  secondary: string;
  separator: string;
  accent: string;
  danger: string;
  good: string;
}

// iOS system colors.
const light: Palette = {
  bg: '#FFFFFF',
  card: '#F2F2F7',
  text: '#000000',
  secondary: '#8E8E93',
  separator: '#C6C6C8',
  accent: '#007AFF',
  danger: '#FF3B30',
  good: '#34C759',
};
const dark: Palette = {
  bg: '#000000',
  card: '#1C1C1E',
  text: '#FFFFFF',
  secondary: '#8E8E93',
  separator: '#38383A',
  accent: '#0A84FF',
  danger: '#FF453A',
  good: '#30D158',
};

const ThemeContext = createContext<{ pref: ThemePref; setPref: (t: ThemePref) => void }>({
  pref: 'system',
  setPref: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => {
    loadTheme().then((t) => {
      setPrefState(t);
      Appearance.setColorScheme(t === 'system' ? 'unspecified' : t);
    });
  }, []);
  const setPref = (t: ThemePref) => {
    setPrefState(t);
    Appearance.setColorScheme(t === 'system' ? 'unspecified' : t);
    saveTheme(t);
  };
  return <ThemeContext.Provider value={{ pref, setPref }}>{children}</ThemeContext.Provider>;
}

export function useThemePref() {
  return useContext(ThemeContext);
}

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}
