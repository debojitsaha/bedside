// Home-screen icon that follows the theme (iOS). The native module is
// optional: on web, Android, or a build without it, nothing changes.
import { useEffect } from 'react';

import { BedsideNative } from '../../modules/bedside-native';
import { useToast } from '../components/ui/Toast';
import { demo } from './demo';
import { useSettings } from './settings';
import { useTheme } from './theme';
import { themeSlug } from './themes';

async function setAppIcon(name: string | null): Promise<boolean> {
  try {
    return (await BedsideNative?.setAppIcon(name)) ?? false;
  } catch {
    return false;
  }
}

/**
 * The alternate icon's native name. app.json lists assets/app-icons/<slug>-<mode>.png
 * and expo-alternate-app-icons registers each as PascalCase: midnight-grape-dark -> MidnightGrapeDark.
 */
export function appIconName(slug: string, mode: string): string {
  return `${slug}-${mode}`
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

/**
 * Keeps the alternate icon (`appIconName(theme, mode)`, null = default) in
 * step with the theme and mode while "Home screen icon follows theme" is on,
 * including when System mode flips. Toasts after each change.
 */
export function useAppIconSync() {
  const { ready: themeReady, theme, scheme } = useTheme();
  const { ready, homeIcon, appIcon, set } = useSettings();
  const toast = useToast();
  const want = homeIcon ? appIconName(themeSlug(theme), scheme) : null;

  useEffect(() => {
    if (demo || !ready || !themeReady || want === appIcon) return;
    let stale = false;
    setAppIcon(want).then((ok) => {
      if (stale || !ok) return;
      set({ appIcon: want });
      toast('Home screen icon updated');
    });
    return () => {
      stale = true;
    };
  }, [want, appIcon, ready, themeReady, set, toast]);
}
