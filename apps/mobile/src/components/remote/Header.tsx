// Remote header: the computer pill (status dot, name, chevron → Computers
// sheet) and the settings circle.
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { Circle, IconButton, Text } from '../ui';

export type Dot = 'good' | 'bad' | 'muted';

export function RemoteHeader({ name, dot, onPill }: { name: string; dot: Dot; onPill: () => void }) {
  const { colors } = useTheme();
  const dotColor = dot === 'good' ? colors.good : dot === 'bad' ? colors.bad : colors.muted;
  return (
    <View className="mb-3.5 flex-row items-center justify-between gap-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}. Switch computer`}
        onPress={onPill}
        className="shrink flex-row items-center gap-2 rounded-full bg-card py-2.5 pl-3.5 pr-3 active:opacity-70"
      >
        <Circle size={8} style={{ backgroundColor: dotColor }} />
        <Text weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
          {name}
        </Text>
        <Icon name="chev" size={18} color={colors.muted} />
      </Pressable>
      <IconButton icon="gear" label="Settings" onPress={() => router.push('/settings')} />
    </View>
  );
}
