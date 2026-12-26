// On/off switch drawn in the theme: accent track when on, line when off. The
// thumb springs across and the track colour blends, on the UI thread; the
// thumb stretches a little while pressed, like the system switch.
import { useEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../lib/theme';
import { SPRING_PRESS, SPRING_SNAP } from '../motion/presets';

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const x = useSharedValue(value ? 1 : 0);
  const press = useSharedValue(0);
  useEffect(() => {
    x.value = reduced ? withTiming(value ? 1 : 0, { duration: 120 }) : withSpring(value ? 1 : 0, SPRING_SNAP);
  }, [value, reduced, x]);

  const off = colors.line;
  const on = colors.accent;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(Math.min(1, Math.max(0, x.value)), [0, 1], [off, on]) }));
  const thumb = useAnimatedStyle(() => {
    const grow = 5 * press.value;
    // Stretch towards the middle: grow to the right when off, to the left when on.
    return { width: 24 + grow, transform: [{ translateX: x.value * (20 - grow) }] };
  });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      onPressIn={() => {
        if (!reduced) press.value = withSpring(1, SPRING_PRESS);
      }}
      onPressOut={() => {
        press.value = withSpring(0, SPRING_SNAP);
      }}
      hitSlop={8}
    >
      <Animated.View style={[{ width: 50, height: 30, borderRadius: 15, padding: 3 }, track]}>
        <Animated.View style={[{ height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' }, thumb]} />
      </Animated.View>
    </Pressable>
  );
}
