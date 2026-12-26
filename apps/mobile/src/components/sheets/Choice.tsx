// A choice chip for sheets: pill on the sheet (bg color), accent when chosen.
// Tighter than Pill so four fit in a row.
import { View } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { cn, Text } from '../ui';

interface Props {
  label: string;
  icon?: IconName;
  active?: boolean;
  onPress: () => void;
  /** Share the row's width with the other chips. */
  grow?: boolean;
  className?: string;
}

export function Choice({ label, icon, active, onPress, grow, className }: Props) {
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      wrapperStyle={grow ? { flex: 1 } : undefined}
      className={cn('rounded-full px-3 py-3', grow && 'w-full', active ? 'bg-accent' : 'bg-bg', className)}
    >
      <View className="flex-row items-center justify-center gap-2">
        {icon ? <Icon name={icon} size={18} color={active ? colors.onAccent : colors.fg} /> : null}
        <Text weight={600} tone={active ? 'on-accent' : 'fg'} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}
