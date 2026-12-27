// Artwork card (16:9 like video thumbnails, at most 200 high, radius 28): the session's image, or a gradient with a
// film icon; the app badge bottom-left. A shimmer stands in while the image
// loads. Swipe sideways to switch sessions: the card follows the finger,
// slides out and the next one slides in (a plain switch with Reduce Motion).
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import type { SessionState } from '@bedside/protocol';
import { siteLabel } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { Skeleton, SPRING_SNAP } from '../motion';
import { Text } from '../ui';

function Fallback() {
  const { colors } = useTheme();
  return (
    <View className="absolute inset-0 items-center justify-center">
      <Svg width="100%" height="100%" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="art" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.accent} stopOpacity={0.6} />
            <Stop offset="1" stopColor={colors.card} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#art)" />
      </Svg>
      <Icon name="film" size={40} color={colors.fg} />
    </View>
  );
}

function Dot({ active }: { active: boolean }) {
  const { colors } = useTheme();
  const on = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    on.value = withSpring(active ? 1 : 0, SPRING_SNAP);
  }, [active, on]);
  const off = colors.line;
  const accent = colors.accent;
  const style = useAnimatedStyle(() => ({
    width: 6 + 10 * on.value,
    backgroundColor: interpolateColor(Math.min(1, Math.max(0, on.value)), [0, 1], [off, accent]),
  }));
  return <Animated.View style={[{ height: 6, borderRadius: 3 }, style]} />;
}

export function Artwork({
  sessions,
  index,
  onIndex,
}: {
  sessions: SessionState[];
  index: number;
  onIndex: (i: number) => void;
}) {
  const s = sessions[index];
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState<string | null>(null);
  // The image URL whose fade-in has finished; until then the shimmer sits underneath.
  const [shown, setShown] = useState<string | null>(null);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setFailed(null), [s?.artwork]);
  useEffect(
    () => () => {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    },
    [],
  );
  const many = sessions.length > 1;
  const width = useSharedValue(1);
  const dx = useSharedValue(0);
  const latest = useRef({ index, count: sessions.length, onIndex, reduced });
  latest.current = { index, count: sessions.length, onIndex, reduced };

  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => latest.current.count > 1 && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        const { index: i, count, reduced: still } = latest.current;
        if (still) return;
        const edge = (i === 0 && g.dx > 0) || (i === count - 1 && g.dx < 0);
        dx.value = edge ? g.dx * 0.3 : g.dx;
      },
      onPanResponderRelease: (_e, g) => {
        const { index: i, count, onIndex: set, reduced: still } = latest.current;
        const dir = g.dx < -40 && i < count - 1 ? 1 : g.dx > 40 && i > 0 ? -1 : 0;
        if (!dir) {
          dx.value = withSpring(0, SPRING_SNAP);
          return;
        }
        if (still) return set(i + dir);
        const w = width.value;
        const commit = () => {
          set(i + dir);
          dx.value = dir * w;
          dx.value = withSpring(0, SPRING_SNAP);
        };
        dx.value = withTiming(-dir * w, { duration: 150 }, (done) => done && scheduleOnRN(commit));
      },
      onPanResponderTerminate: () => {
        dx.value = withSpring(0, SPRING_SNAP);
      },
    }),
  ).current;

  const slide = useAnimatedStyle(() => ({
    opacity: 1 - 0.4 * Math.min(1, Math.abs(dx.value) / Math.max(1, width.value)),
    transform: [{ translateX: dx.value }],
  }));

  if (!s) return null;
  const showImage = !!s.artwork && failed !== s.artwork;
  const loading = showImage && shown !== s.artwork;
  return (
    <View>
      <View
        className="overflow-hidden rounded-[28px] bg-card"
        style={{ width: '100%', aspectRatio: 16 / 9, maxHeight: 200 }}
        onLayout={(e) => {
          width.value = e.nativeEvent.layout.width;
        }}
        {...swipe.panHandlers}
      >
        <Animated.View style={[{ flex: 1 }, slide]}>
          {loading ? (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <Skeleton height="auto" radius={0} style={{ flex: 1 }} />
            </View>
          ) : null}
          {showImage ? (
            // The whole image always shows (contain); a blurred copy fills any gap
            // when its shape differs from the card, so nothing gets cropped.
            <Image
              source={{ uri: s.artwork }}
              style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.55 }}
              contentFit="cover"
              blurRadius={24}
            />
          ) : null}
          {showImage ? (
            <Image
              source={{ uri: s.artwork }}
              style={{ position: 'absolute', width: '100%', height: '100%' }}
              contentFit="contain"
              transition={220}
              onLoad={() => {
                // Drop the shimmer once the image has faded in over it.
                const url = s.artwork ?? null;
                if (fadeTimer.current) clearTimeout(fadeTimer.current);
                fadeTimer.current = setTimeout(() => setShown(url), 240);
              }}
              onError={() => setFailed(s.artwork ?? null)}
            />
          ) : (
            <Fallback />
          )}
          <View className="absolute bottom-3 left-3 rounded-full bg-bg px-2.5 py-1">
            <Text size={10} weight={700} caps>
              {siteLabel(s.site, s.app)}
            </Text>
          </View>
        </Animated.View>
      </View>
      {many ? (
        <View className="mt-2.5 flex-row justify-center gap-1.5">
          {sessions.map((x, i) => (
            <Dot key={x.id} active={i === index} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
