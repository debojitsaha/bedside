// Wraps the remote: keeps the screen awake and, after the chosen idle time,
// fades in a 92% black overlay with a faint "Tap to wake". The touch that
// wakes it does nothing else.
//
// The idle time only counts while the remote is really in front of the user:
// the app is active, this screen is focused (not under Settings or the
// trackpad) and no sheet covers it. Whenever one of those changes the overlay
// lifts and the count starts again, so the app never opens already dimmed
// (a timer left running in the background would fire on return).
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, Platform, Pressable, View } from 'react-native';

import { demo } from '../../lib/demo';
import { useAnyOverlay } from '../../lib/overlay';
import { useSettings } from '../../lib/settings';
import { Text } from '../ui';

const TAG = 'bedside-remote';
const DEMO_DIMMED = demo?.screen === 'dimmed';

function useAppActive() {
  const [active, setActive] = useState(Platform.OS === 'web' || AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

export function RemoteFrame({ children, dimEnabled = true }: { children: ReactNode; dimEnabled?: boolean }) {
  const { dim } = useSettings();
  const appActive = useAppActive();
  const covered = useAnyOverlay();
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const counting = dimEnabled && appActive && focused && !covered && dim > 0;

  const [dimmed, setDimmed] = useState(DEMO_DIMMED);
  const fade = useRef(new Animated.Value(DEMO_DIMMED ? 0.92 : 0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    activateKeepAwakeAsync(TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(TAG).catch(() => {});
    };
  }, []);

  const arm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (counting) timer.current = setTimeout(() => setDimmed(true), dim * 1000);
  }, [counting, dim]);

  // Start over whenever counting starts or stops: awake, with a fresh count.
  useEffect(() => {
    if (DEMO_DIMMED) return;
    setDimmed(false);
    arm();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [arm]);

  useEffect(() => {
    if (DEMO_DIMMED) return;
    Animated.timing(fade, { toValue: dimmed ? 0.92 : 0, duration: dimmed ? 600 : 150, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [dimmed, fade]);

  return (
    <View className="flex-1" onTouchStart={arm}>
      {children}
      {dimmed ? (
        <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', opacity: fade }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tap to wake the remote"
            style={{ flex: 1, width: '100%' }}
            onPressIn={() => {
              setDimmed(false);
              arm();
            }}
          >
            <View pointerEvents="none" className="flex-1 items-center justify-center">
              <Text size={13} weight={500} tone="white" className="text-center" style={{ opacity: 0.4 }}>
                Tap to wake
              </Text>
            </View>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}
