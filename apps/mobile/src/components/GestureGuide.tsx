// Shown once after the first pairing: how the touch area works.
import { View } from 'react-native';

import { useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';
import { Icon, type IconName } from './Icon';
import { Button, Circle, Sheet, Text } from './ui';

export function GestureGuide({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const { colors } = useTheme();
  const { jump } = useSettings();
  const rows: [IconName, string][] = [
    ['tap', 'Tap to play or pause'],
    ['lr', `Swipe sideways to jump ${jump} s`],
    ['ud', 'Swipe up or down for volume'],
    ['dbl', `Double-tap a side to jump ${jump} s`],
  ];
  return (
    <Sheet visible={visible} onClose={onDone} title="The touch area" dim={0}>
      <View className="mb-5 gap-3.5">
        {rows.map(([icon, label]) => (
          <View key={icon} className="flex-row items-center gap-3.5">
            <Circle size={40} className="bg-bg">
              <Icon name={icon} size={20} color={colors.accent} />
            </Circle>
            <Text weight={500} className="flex-1">
              {label}
            </Text>
          </View>
        ))}
      </View>
      <Button label="Got it" onPress={onDone} />
    </Sheet>
  );
}
