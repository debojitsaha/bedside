// Bottom sheet: springs up over a fading backdrop, radius 32 top corners, a
// grab handle, card background. Tap the backdrop or drag it down to close;
// dragging up meets rubber-band resistance. Movement runs on the UI thread
// (the drag writes shared values, no re-renders). Reduce Motion: it fades.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Modal, PanResponder, Pressable, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemeScope } from '../../lib/theme';
import { SPRING_SHEET } from '../motion/presets';
import { Text } from './Text';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Backdrop darkness, 0..1. */
  dim?: number;
  children: ReactNode;
}

/** iOS-style rubber band: the further you pull, the less it moves. */
function rubber(dist: number, limit = 120) {
  return limit * (1 - 1 / ((dist * 0.55) / limit + 1));
}

export function Sheet({ visible, onClose, title, dim = 0.5, children }: Props) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const screen = Dimensions.get('window').height;
  const h = useSharedValue(screen);
  const y = useSharedValue(screen);
  const shown = useSharedValue(0);
  const live = useRef({ onClose });
  live.current = { onClose };

  useEffect(() => {
    if (visible && !mounted) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    if (visible) {
      if (reduced) {
        y.value = 0;
        shown.value = withTiming(1, { duration: 200 });
      } else {
        shown.value = 1;
        y.value = withSpring(0, SPRING_SHEET);
      }
      return;
    }
    const unmount = () => setMounted(false);
    if (reduced) shown.value = withTiming(0, { duration: 180 }, (done) => done && scheduleOnRN(unmount));
    else y.value = withTiming(h.value, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => done && scheduleOnRN(unmount));
  }, [visible, mounted, reduced, h, y, shown]);

  const drag = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
      onPanResponderGrant: () => cancelAnimation(y),
      onPanResponderMove: (_e, g) => {
        y.value = g.dy >= 0 ? g.dy : -rubber(-g.dy);
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy > Math.min(120, h.value * 0.3) || g.vy > 0.9) live.current.onClose();
        else y.value = withSpring(0, { ...SPRING_SHEET, velocity: g.vy * 1000 });
      },
      onPanResponderTerminate: () => {
        y.value = withSpring(0, SPRING_SHEET);
      },
    }),
  ).current;

  const backdrop = useAnimatedStyle(() => ({
    opacity: dim * shown.value * Math.min(1, Math.max(0, 1 - y.value / Math.max(1, h.value))),
  }));
  const sheet = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: y.value }] }));

  if (!mounted) return null;
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <ThemeScope style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, backdrop]}>
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={sheet}
          onLayout={(e) => {
            h.value = e.nativeEvent.layout.height;
          }}
          {...drag.panHandlers}
        >
          <View className="rounded-t-[32px] bg-card px-[18px] pt-2.5" style={{ paddingBottom: insets.bottom + 18 }}>
            <View className="mb-4 h-[5px] w-10 self-center rounded-full bg-line" />
            {title ? (
              <Text size={18} weight={700} className="mb-4">
                {title}
              </Text>
            ) : null}
            {children}
          </View>
          {/* Card colour below the sheet, so a spring overshoot or a pull up never shows a gap. */}
          <View className="absolute left-0 right-0 bg-card" style={{ top: '100%', height: 400 }} />
        </Animated.View>
      </ThemeScope>
    </Modal>
  );
}
