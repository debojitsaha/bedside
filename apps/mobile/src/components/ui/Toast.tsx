// A short confirmation pill at the bottom for 2 s: fg background, bg text,
// tick icon. Slides up with a spring and fades; slides down to leave.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { SPRING_SNAP } from '../motion/presets';
import { Text } from './Text';

const Ctx = createContext<(message: string, ms?: number) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useSharedValue(0);
  const lift = useSharedValue(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (m: string, ms = 2000) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(m);
      opacity.value = withTiming(1, { duration: 180 });
      lift.value = reduced ? 0 : withSpring(0, SPRING_SNAP);
      const clear = () => setMessage(null);
      timer.current = setTimeout(() => {
        opacity.value = withTiming(0, { duration: 180 }, (done) => done && scheduleOnRN(clear));
        if (!reduced) lift.value = withTiming(1, { duration: 180 });
      }, ms);
    },
    [opacity, lift, reduced],
  );

  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: lift.value * 24 }] }));

  return (
    <Ctx.Provider value={show}>
      {children}
      {message ? (
        <View pointerEvents="none" className="absolute left-0 right-0 items-center" style={{ bottom: insets.bottom + 24 }}>
          <Animated.View style={style}>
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
