// A short confirmation pill at the bottom for 2 s: fg background, bg text, tick icon.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { Text } from './Text';

const Ctx = createContext<(message: string, ms?: number) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const shown = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (m: string, ms = 2000) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(m);
      Animated.timing(shown, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(shown, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setMessage(null));
      }, ms);
    },
    [shown],
  );

  return (
    <Ctx.Provider value={show}>
      {children}
      {message ? (
        <View pointerEvents="none" className="absolute left-0 right-0 items-center" style={{ bottom: insets.bottom + 24 }}>
          <Animated.View
            style={{
              opacity: shown,
              transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            }}
          >
            <View className="flex-row items-center gap-2 rounded-full bg-fg px-4 py-3">
              <Icon name="tick" size={18} color={colors.bg} />
              <Text weight={600} tone="bg">
                {message}
              </Text>
            </View>
          </Animated.View>
        </View>
      ) : null}
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
