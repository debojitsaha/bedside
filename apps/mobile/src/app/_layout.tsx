import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { ConnectionProvider } from '../lib/connection';
import { ThemeProvider, usePalette } from '../lib/theme';

function Screens() {
  const p = usePalette();
  return (
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.bg },
          headerTintColor: p.accent,
          headerTitleStyle: { color: p.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: p.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'bedside' }} />
        <Stack.Screen name="pair" options={{ title: 'Pair a computer', presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ConnectionProvider>
        <Screens />
      </ConnectionProvider>
    </ThemeProvider>
  );
}
