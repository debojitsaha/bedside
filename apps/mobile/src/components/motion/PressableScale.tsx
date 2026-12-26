// A Pressable that dips to 96% (and a touch of opacity) while pressed and
// springs back on release, on the UI thread. className styles the Pressable;
// wrapperStyle lays out the animated wrapper (e.g. flex: 1 in a row).
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import { SPRING_PRESS, SPRING_RELEASE } from './presets';

export interface PressableScaleProps extends PressableProps {
  className?: string;
  /** Scale while pressed (0.96; rows use 0.98). */
  scaleTo?: number;
  wrapperStyle?: StyleProp<ViewStyle>;
}

export function PressableScale({ scaleTo = 0.96, wrapperStyle, onPressIn, onPressOut, ...props }: PressableScaleProps) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - Math.max(0, p.value) * 0.18,
    transform: [{ scale: reduced ? 1 : 1 - (1 - scaleTo) * p.value }],
  }));
  return (
    <Animated.View style={[wrapperStyle, style]}>
      <Pressable
        onPressIn={(e) => {
          p.value = withSpring(1, SPRING_PRESS);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          p.value = withSpring(0, SPRING_RELEASE);
          onPressOut?.(e);
        }}
        {...props}
      />
    </Animated.View>
  );
}
