// Wraps the remote: keeps the screen awake and, after the chosen idle time,
// fades in a 92% black overlay. The touch that wakes it does nothing else.
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, View } from 'react-native';

import { useSettings } from '../../lib/settings';

const TAG = 'bedside-remote';

export function RemoteFrame({ children, dimEnabled = true }: { children: ReactNode; dimEnabled?: boolean }) {
  const { dim } = useSettings();
  const [dimmed, setDimmed] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seconds = dimEnabled ? dim : 0;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    activateKeepAwakeAsync(TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(TAG).catch(() => {});
    };
  }, []);

  const arm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (seconds > 0) timer.current = setTimeout(() => setDimmed(true), seconds * 1000);
  }, [seconds]);

  useEffect(() => {
    arm();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [arm]);

  useEffect(() => {
    Animated.timing(fade, { toValue: dimmed ? 0.92 : 0, duration: dimmed ? 600 : 150, useNativeDriver: true }).start();
  }, [dimmed, fade]);

  return (
    <View className="flex-1" onTouchStart={arm}>
      {children}
      {dimmed ? (
        <Animated.View style={{ position: 'absolute', inset: 0, backgroundColor: '#000', opacity: fade }}>
          <Pressable
            accessibilityLabel="Wake the remote"
            style={{ flex: 1 }}
            onPressIn={() => {
              setDimmed(false);
              arm();
            }}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}
