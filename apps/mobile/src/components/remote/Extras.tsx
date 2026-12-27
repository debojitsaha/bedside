// The row of small circles under the action pills: speed, audio, up next,
// search and trackpad, each only when the site or the computer offers it.
// Speed shows the player's real rate: off normal speed the circle is accent
// with the rate (e.g. "1.5×") on a small badge.
import { router } from 'expo-router';
import { View } from 'react-native';

import { hasCap, type SessionState } from '@bedside/protocol';
import { useConnection } from '../../lib/connectionContext';
import { useHaptics } from '../../lib/settings';
import type { IconName } from '../Icon';
import { speedLabel } from '../sheets/SpeedSheet';
import { IconButton, Text } from '../ui';

export type ExtraSheet = 'speed' | 'audio' | 'upnext' | 'search';

export function Extras({ session, onOpen }: { session: SessionState; onOpen: (sheet: ExtraSheet) => void }) {
  const { features } = useConnection();
  const { tick } = useHaptics();
  const items: { icon: IconName; label: string; press: () => void; badge?: string }[] = [];
  if (hasCap(session, 'speed')) {
    const rate = session.speed;
    const badge = rate != null && Math.abs(rate - 1) >= 0.01 ? speedLabel(rate) : undefined;
    items.push({ icon: 'speed', label: badge ? `Speed, ${badge}` : 'Speed', press: () => onOpen('speed'), badge });
  }
  if (hasCap(session, 'audio') && (session.audio_tracks?.length ?? 0) > 1) items.push({ icon: 'lang', label: 'Audio', press: () => onOpen('audio') });
  if (hasCap(session, 'up_next') && session.up_next?.length) items.push({ icon: 'list', label: 'Up next', press: () => onOpen('upnext') });
  if (features.includes('open')) items.push({ icon: 'search', label: 'Search', press: () => onOpen('search') });
  if (features.includes('trackpad')) items.push({ icon: 'mouse', label: 'Trackpad', press: () => router.push('/trackpad') });
  if (!items.length) return null;
  return (
    <View className="mb-3 flex-row justify-center gap-3">
      {items.map((it) => (
        <View key={it.icon}>
          <IconButton icon={it.icon} label={it.label} size={44} variant={it.badge ? 'accent' : 'card'} onPress={() => (tick(), it.press())} />
          {it.badge ? (
            <View pointerEvents="none" className="absolute -bottom-1.5 left-0 right-0 items-center">
              <View className="rounded-full bg-bg px-1.5">
                <Text size={10} weight={700} tone="accent" tabular numberOfLines={1}>
                  {it.badge}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}
