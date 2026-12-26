// Segmented control: a pill track with the chosen option as an accent pill
// that slides between options. onChange also gets the tap point (for the
// theme reveal).
import { useEffect, useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../lib/theme';
import { SPRING_SNAP } from '../motion/presets';
import { cn } from './cn';
import { Text } from './Text';

interface Props<T extends string | number> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T, e?: GestureResponderEvent) => void;
  /** On a card surface: track in bg. */
  inset?: boolean;
  small?: boolean;
  /**
   * Slide the pill (default). Off where the change itself is animated
   * another way, e.g. the theme reveal snapshots the screen.
   */
  animated?: boolean;
}

export function Segment<T extends string | number>({ options, value, onChange, inset, small, animated = true }: Props<T>) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const pos = useSharedValue(index);
  const seg = useSharedValue(0);

  useEffect(() => {
    pos.value = reduced || !animated ? withTiming(index, { duration: 0 }) : withSpring(index, SPRING_SNAP);
  }, [index, reduced, animated, pos]);
  useEffect(() => {
    seg.value = width / options.length;
  }, [width, options.length, seg]);

  const pill = useAnimatedStyle(() => ({ width: seg.value, transform: [{ translateX: pos.value * seg.value }] }));

  return (
    <View accessibilityRole="tablist" className={cn('flex-row rounded-full p-1', inset ? 'bg-bg' : 'bg-card')}>
      <View
        pointerEvents="none"
        className="absolute bottom-1 left-1 right-1 top-1"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {width > 0 ? <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 999, backgroundColor: colors.accent }, pill]} /> : null}
      </View>
      {options.map((o, i) => {
        const on = i === index;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={(e) => onChange(o.value, e)}
            className={cn('flex-1 items-center rounded-full', small ? 'py-2' : 'py-2.5', on && width === 0 && 'bg-accent')}
          >
            <Text size={small ? 13 : 14} weight={600} tone={on ? 'on-accent' : 'fg'} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
