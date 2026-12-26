// A burst of small dots from the centre of whatever it sits over. Bump
// `trigger` (a counter) to fire it: 8 dots fly out and fade in 500 ms, all
// driven by one shared value on the UI thread. Nothing with Reduce Motion.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

function Dot({ p, angle, distance, size, color }: { p: SharedValue<number>; angle: number; distance: number; size: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const d = distance * p.value;
    return {
      opacity: p.value >= 1 ? 0 : 1 - p.value * p.value,
      transform: [{ translateX: Math.cos(angle) * d }, { translateY: Math.sin(angle) * d }, { scale: 1 - 0.6 * p.value }],
    };
  });
  return (
    <Animated.View
      style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]}
    />
  );
}

interface Props {
  trigger: number;
  color: string;
  count?: number;
  /** How far the dots travel, in points. */
  distance?: number;
  size?: number;
}

export function ParticleBurst({ trigger, color, count = 8, distance = 44, size = 6 }: Props) {
  const reduced = useReducedMotion();
  const p = useSharedValue(1);
  useEffect(() => {
    if (!trigger || reduced) return;
    p.value = 0;
    p.value = withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) });
  }, [trigger, reduced, p]);
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, i) => {
        // Spread evenly with a little wobble so it doesn't look like a clock face.
        const angle = (i / count) * Math.PI * 2 + (i % 2 ? 0.18 : -0.12);
        return <Dot key={i} p={p} angle={angle} distance={distance * (i % 3 === 0 ? 1.15 : 0.9)} size={size} color={color} />;
      })}
    </View>
  );
}
