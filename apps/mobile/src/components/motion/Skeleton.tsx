// Shimmer placeholders: a block in the theme's line colour with a soft
// highlight sweeping across (a gentle pulse with Reduce Motion). The sweep
// runs on the UI thread; blocks mounted together stay in step.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../../lib/theme';
import { fadeIn, fadeOut } from './presets';

const BAND = 160;

interface Props {
  width?: ViewStyle['width'];
  height?: ViewStyle['height'];
  radius?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({ width, height = 14, radius = 999, className, style }: Props) {
  const { colors, scheme } = useTheme();
  const reduced = useReducedMotion();
  const id = `sk${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const w = useSharedValue(0);
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = reduced
      ? withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }), -1, true)
      : withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) }), -1, false);
    return () => cancelAnimation(t);
  }, [reduced, t]);

  const band = useAnimatedStyle(() =>
    reduced
      ? { opacity: 0.35 + t.value * 0.65 }
      : { transform: [{ translateX: -BAND + t.value * (w.value + BAND * 2) - BAND / 2 }] },
  );
  const light = scheme === 'light';
  const hl = light ? '#FFFFFF' : colors.fg;
  const peak = light ? 0.55 : 0.09;

  return (
    <View
      className={className}
      onLayout={(e) => {
        w.value = e.nativeEvent.layout.width;
      }}
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.line, overflow: 'hidden' }, style]}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, width: reduced ? '100%' : BAND }, band]}>
        {reduced ? (
          <View style={{ flex: 1, backgroundColor: hl, opacity: peak }} />
        ) : (
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={hl} stopOpacity={0} />
                <Stop offset="0.5" stopColor={hl} stopOpacity={peak} />
                <Stop offset="1" stopColor={hl} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
        )}
      </Animated.View>
    </View>
  );
}

/** A list row placeholder: circle + two lines, padded like ListRow. */
export function SkeletonRow() {
  return (
    <View className="flex-row items-center gap-3 px-4 py-[13px]">
      <Skeleton width={22} height={22} />
      <View className="flex-1 gap-1.5">
        <Skeleton width="55%" height={13} />
        <Skeleton width="35%" height={10} />
      </View>
    </View>
  );
}

/**
 * Shows `skeleton` while loading, then crossfades to the children. The
 * first render skips the fade when nothing was loading.
 */
export function SkeletonSwap({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  const [wasLoading] = useState(loading);
  return loading ? (
    <Animated.View key="skeleton" exiting={fadeOut(180)}>
      {skeleton}
    </Animated.View>
  ) : (
    <Animated.View key="content" entering={wasLoading ? fadeIn(240) : undefined}>
      {children}
    </Animated.View>
  );
}
