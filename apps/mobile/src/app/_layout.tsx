import '../global.css';

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeTransitionProvider } from '../components/motion';
import { ToastProvider } from '../components/ui';
import { useAppIconSync } from '../lib/appIcon';
import { ConnectionProvider } from '../lib/connection';
import { demo } from '../lib/demo';
import { MockConnectionProvider } from '../lib/mock';
import { SettingsProvider } from '../lib/settings';
import { ThemeProvider, ThemeScope, useTheme } from '../lib/theme';
import { Demo } from '../screens/Demo';

SplashScreen.preventAutoHideAsync();

function AppIconSync() {
  useAppIconSync();
  return null;
}

function Root({ children }: { children: ReactNode }) {
  const { colors, scheme } = useTheme();
  return (
    <ThemeScope style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ThemeTransitionProvider>
        <ToastProvider>
          <AppIconSync />
          {children}
        </ToastProvider>
      </ThemeTransitionProvider>
    </ThemeScope>
  );
}

// Pushes slide in from the right on both platforms (the iOS default); the
// camera rises from the bottom and the code check fades in like a modal.
// Reduce Motion: everything fades.
function Screens() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: reduced ? 'fade' : 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen
        name="pair"
        options={{ animation: reduced ? 'fade' : 'slide_from_bottom', contentStyle: { backgroundColor: '#000' } }}
      />
      <Stack.Screen name="type" />
      <Stack.Screen name="match" options={{ gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="settings" />
      <Stack.Screen name="appearance" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const ready = fontsLoaded || !!fontError;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SettingsProvider>
          {demo ? (
            <MockConnectionProvider screen={demo.screen}>
              <Root>
                <Demo screen={demo.screen} />
              </Root>
            </MockConnectionProvider>
          ) : (
            <ConnectionProvider>
              <Root>
                <Screens />
              </Root>
            </ConnectionProvider>
          )}
        </SettingsProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
