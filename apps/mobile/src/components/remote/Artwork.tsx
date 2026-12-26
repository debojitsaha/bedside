// Artwork card (140 high, radius 28): the session's image, or a gradient with a
// film icon; the app badge bottom-left. Swipe sideways to switch sessions.
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { SessionState } from '@bedside/protocol';
import { siteLabel } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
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
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => setFailed(null), [s?.artwork]);
  const many = sessions.length > 1;
  const latest = useRef({ index, count: sessions.length, onIndex });
  latest.current = { index, count: sessions.length, onIndex };
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => latest.current.count > 1 && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderRelease: (_e, g) => {
        const { index: i, count, onIndex: set } = latest.current;
        if (g.dx < -40 && i < count - 1) set(i + 1);
        else if (g.dx > 40 && i > 0) set(i - 1);
      },
    }),
  ).current;

  if (!s) return null;
  const showImage = !!s.artwork && failed !== s.artwork;
  return (
    <View>
      <View className="h-[140px] overflow-hidden rounded-[28px] bg-card" {...swipe.panHandlers}>
        {showImage ? (
          <Image
            source={{ uri: s.artwork }}
            style={{ position: 'absolute', width: '100%', height: '100%' }}
            contentFit="cover"
            transition={200}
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
      </View>
      {many ? (
        <View className="mt-2.5 flex-row justify-center gap-1.5">
          {sessions.map((x, i) => (
            <View key={x.id} className={i === index ? 'h-1.5 w-4 rounded-full bg-accent' : 'h-1.5 w-1.5 rounded-full bg-line'} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
