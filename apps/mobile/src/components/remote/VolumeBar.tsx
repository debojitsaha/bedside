// Volume pill: down, a 6-high level bar (the computer's volume when it reports
// one), up.
import { Pressable, View } from 'react-native';

import type { VolumeState } from '../../lib/connection';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';

export function VolumeBar({ volume, onStep }: { volume: VolumeState | null; onStep: (up: boolean) => void }) {
  const { colors } = useTheme();
  const { tick } = useHaptics();
  const level = volume ? Math.min(100, Math.max(0, volume.level)) : 0;
  const button = (up: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={up ? 'Volume up' : 'Volume down'}
      hitSlop={8}
      onPress={() => (tick(), onStep(up))}
      className="items-center justify-center active:opacity-60"
      style={{ width: 40, height: 40, borderRadius: 20 }}
    >
      <Icon name={up ? 'vu' : volume?.muted ? 'mute' : 'vd'} size={22} color={colors.fg} />
    </Pressable>
  );
  return (
    <View className="mt-3 flex-row items-center gap-1 rounded-full bg-card px-1.5 py-1">
      {button(false)}
      <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
        {volume ? (
          <View className={volume.muted ? 'h-1.5 bg-muted' : 'h-1.5 bg-accent'} style={{ width: `${level}%` }} />
        ) : null}
      </View>
      {button(true)}
    </View>
  );
}
