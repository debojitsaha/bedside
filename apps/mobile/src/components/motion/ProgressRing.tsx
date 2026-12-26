// A ring that fills with `progress` (0..1), animated on the UI thread, or
// spins a short arc when `indeterminate` (connecting). Anything passed as
// children sits in the middle (an icon, the minutes left).
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '../../lib/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  size?: number;
  stroke?: number;
  /** 0..1; ignored when indeterminate. */
  progress?: number;
  indeterminate?: boolean;
  color?: string;
  trackColor?: string;
  /** Milliseconds for a progress change to animate. */
  duration?: number;
  children?: ReactNode;
}

export function ProgressRing({ size = 44, stroke = 4, progress = 0, indeterminate, color, trackColor, duration = 450, children }: Props) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(1, Math.max(0, progress));
  const p = useSharedValue(clamped);
  const spin = useSharedValue(0);

  useEffect(() => {
    p.value = withTiming(clamped, { duration: reduced ? 0 : duration, easing: Easing.out(Easing.cubic) });
  }, [clamped, duration, reduced, p]);

  useEffect(() => {
    if (!indeterminate) {
      cancelAnimation(spin);
      spin.value = 0;
      return;
    }
    spin.value = 0;
    spin.value = withRepeat(withTiming(1, { duration: reduced ? 1800 : 900, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(spin);
  }, [indeterminate, reduced, spin]);

  const arc = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - (indeterminate ? 0.28 : p.value)) }));
  const rotate = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360 - 90}deg` }] }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, rotate]}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor ?? colors.line} strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color ?? colors.accent}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            fill="none"
            animatedProps={arc}
          />
        </Svg>
      </Animated.View>
      {children}
    </View>
  );
}
