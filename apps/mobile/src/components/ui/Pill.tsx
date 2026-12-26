// Chips: label (and icon) in a fully rounded pill. `active` = accent.
import { View } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { cn } from './cn';
import { Text, type Tone } from './Text';

interface Props {
  label: string;
  icon?: IconName;
  active?: boolean;
  /** On a card surface: use bg instead of card. */
  inset?: boolean;
  tone?: Tone;
  onPress?: () => void;
  className?: string;
}

export function Pill({ label, icon, active, inset, tone, onPress, className }: Props) {
  const { colors } = useTheme();
  const textTone: Tone = tone ?? (active ? 'on-accent' : 'fg');
  const iconColor = active ? colors.onAccent : tone === 'bad' ? colors.bad : tone === 'accent' ? colors.accent : colors.fg;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      className={cn(
        'rounded-full px-4 py-3',
        active ? 'bg-accent' : inset ? 'bg-bg' : 'bg-card',
        className,
      )}
    >
      <View className="flex-row items-center justify-center gap-2">
        {icon ? <Icon name={icon} size={18} color={iconColor} /> : null}
        <Text weight={600} tone={textTone} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}
