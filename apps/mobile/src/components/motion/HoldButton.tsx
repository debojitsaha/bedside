// Hold to confirm: a pill that fills over `duration` while held and fires
// onConfirm (with a haptic) when full. Letting go early drains it and shows
// "Press and hold" for a moment, so a stray tap never disconnects or forgets.
// Screen readers get a plain activate action instead of the hold.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useSettings } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { cn } from '../ui/cn';
import { Text } from '../ui/Text';
import { SPRING_PRESS, SPRING_RELEASE } from './presets';

interface Props {
  label: string;
  /** Shown while holding. */
  holdLabel?: string;
  /** Shown for a moment after letting go too early. */
  hintLabel?: string;
  icon?: IconName;
  tone?: 'bad' | 'fg';
  /** On a card surface: bg instead of card. */
  inset?: boolean;
  /** pill: tinted text on card/bg (default). solid: white on the tone colour, for swipe actions. */
  variant?: 'pill' | 'solid';
  duration?: number;
  onConfirm: () => void;
  className?: string;
  /** Layout for the animated wrapper (e.g. flex: 1 to fill a swipe action). */
  wrapperStyle?: StyleProp<ViewStyle>;
}

export function HoldButton({
  label,
  holdLabel = 'Keep holding',
  hintLabel = 'Press and hold',
  icon,
  tone = 'bad',
  inset,
  variant = 'pill',
  duration = 800,
  onConfirm,
  className,
  wrapperStyle,
}: Props) {
  const { colors } = useTheme();
  const { haptics } = useSettings();
  const reduced = useReducedMotion();
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmed = useRef(false);
  const width = useSharedValue(0);
  const fill = useSharedValue(0);
  const press = useSharedValue(0);
  const solid = variant === 'solid';
  const toneColor = tone === 'bad' ? colors.bad : colors.fg;
  const color = solid ? '#FFFFFF' : toneColor;

  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  const confirm = () => {
    confirmed.current = true;
    setHolding(false);
    setHint(false);
    if (haptics && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onConfirm();
    fill.value = withTiming(0, { duration: 250 });
  };

  const released = () => {
    setHolding(false);
    if (confirmed.current) {
      confirmed.current = false;
      return;
    }
    fill.value = withTiming(0, { duration: 180 });
    setHint(true);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(false), 1400);
  };

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (fill.value - 1) * width.value }] }));
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: reduced ? 1 : 1 - 0.03 * press.value }] }));

  const text = holding ? holdLabel : hint ? hintLabel : label;
  return (
    <Animated.View style={[wrapperStyle, scaleStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Press and hold to confirm"
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && onConfirm()}
        onLayout={(e) => {
          width.value = e.nativeEvent.layout.width;
        }}
        onPressIn={() => {
          setHolding(true);
          press.value = withSpring(1, SPRING_PRESS);
          if (haptics && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
          fill.value = withTiming(1, { duration: duration * (1 - fill.value), easing: Easing.linear }, (done) => {
            if (done) scheduleOnRN(confirm);
          });
        }}
        onPressOut={() => {
          press.value = withSpring(0, SPRING_RELEASE);
          released();
        }}
        className={cn('overflow-hidden', solid ? 'items-center justify-center px-3' : cn('rounded-full px-4 py-3', inset ? 'bg-bg' : 'bg-card'), className)}
        style={solid ? { backgroundColor: toneColor } : undefined}
      >
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: color, opacity: solid ? 0.3 : 0.22 }, fillStyle]}
        />
        <View className="flex-row items-center justify-center gap-2">
          {icon ? <Icon name={icon} size={18} color={color} /> : null}
          <Text weight={600} tone={solid ? 'white' : tone} numberOfLines={1}>
            {text}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}
