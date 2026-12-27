// Sheet title with a leading accent icon ("timer · Sleep timer") and an
// optional muted line under it that says what the sheet is for.
import { View } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { Text } from '../ui';

export function SheetTitle({ icon, title, subtitle }: { icon: IconName; title: string; subtitle?: string }) {
  const { colors } = useTheme();
  return (
    <View className="mb-4">
      <View className="flex-row items-center gap-2.5">
        <Icon name={icon} size={24} color={colors.accent} />
        <Text size={18} weight={700}>
          {title}
        </Text>
      </View>
      {subtitle ? (
        <Text size={13} tone="muted" className="mt-1.5">
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}
