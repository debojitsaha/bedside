// Sheet title with a leading accent icon ("timer · Sleep timer").
import { View } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { Text } from '../ui';

export function SheetTitle({ icon, title }: { icon: IconName; title: string }) {
  const { colors } = useTheme();
  return (
    <View className="mb-4 flex-row items-center gap-2.5">
      <Icon name={icon} size={24} color={colors.accent} />
      <Text size={18} weight={700}>
        {title}
      </Text>
    </View>
  );
}
