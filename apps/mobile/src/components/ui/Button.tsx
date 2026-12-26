// Full-width pill buttons. primary: accent; secondary: card (or bg when the
// button sits on a card, `inset`); destructive: secondary with red text; ghost: text only.
import { View, type PressableProps } from 'react-native';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { cn } from './cn';
import { Text, type Tone } from './Text';

type Variant = 'primary' | 'secondary' | 'destructive' | 'ghost';

interface Props extends Omit<PressableProps, 'children'> {
  label: string;
  variant?: Variant;
  icon?: IconName;
  inset?: boolean;
  className?: string;
}

const TONE: Record<Variant, Tone> = { primary: 'on-accent', secondary: 'fg', destructive: 'bad', ghost: 'accent' };

export function Button({ label, variant = 'primary', icon, inset, className, disabled, ...props }: Props) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? 'bg-accent' : variant === 'ghost' ? 'bg-transparent' : inset ? 'bg-bg' : 'bg-card';
  const iconColor = { primary: colors.onAccent, secondary: colors.fg, destructive: colors.bad, ghost: colors.accent }[variant];
  return (
    <PressableScale
      accessibilityRole="button"
      disabled={disabled}
      className={cn('w-full rounded-full px-5 py-[14px]', bg, disabled && 'opacity-40', className)}
      {...props}
    >
      <View className="flex-row items-center justify-center gap-2">
        {icon ? <Icon name={icon} size={20} color={iconColor} /> : null}
        <Text weight={variant === 'primary' ? 700 : 600} tone={TONE[variant]}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}
