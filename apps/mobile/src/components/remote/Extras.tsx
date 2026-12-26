// The row of small circles under the action pills: speed, audio, up next,
// search and trackpad, each only when the site or the computer offers it.
import { router } from 'expo-router';
import { View } from 'react-native';

import { hasCap, type SessionState } from '@bedside/protocol';
import { useConnection } from '../../lib/connectionContext';
import { useHaptics } from '../../lib/settings';
import type { IconName } from '../Icon';
import { IconButton } from '../ui';

export type ExtraSheet = 'speed' | 'audio' | 'upnext' | 'search';

export function Extras({ session, onOpen }: { session: SessionState; onOpen: (sheet: ExtraSheet) => void }) {
  const { features } = useConnection();
  const { tick } = useHaptics();
  const items: { icon: IconName; label: string; press: () => void }[] = [];
  if (hasCap(session, 'speed')) items.push({ icon: 'speed', label: 'Speed', press: () => onOpen('speed') });
  if (hasCap(session, 'audio') && (session.audio_tracks?.length ?? 0) > 1) items.push({ icon: 'lang', label: 'Audio', press: () => onOpen('audio') });
  if (hasCap(session, 'up_next') && session.up_next?.length) items.push({ icon: 'list', label: 'Up next', press: () => onOpen('upnext') });
  if (features.includes('open')) items.push({ icon: 'search', label: 'Search', press: () => onOpen('search') });
  if (features.includes('trackpad')) items.push({ icon: 'mouse', label: 'Trackpad', press: () => router.push('/trackpad') });
  if (!items.length) return null;
  return (
    <View className="mb-3 flex-row justify-center gap-3">
      {items.map((it) => (
        <IconButton key={it.label} icon={it.icon} label={it.label} size={44} onPress={() => (tick(), it.press())} />
      ))}
    </View>
  );
}
