// Circle icon buttons: 40 (header), 50 (transport), 68 (play / pause).
// `repeat` fires onPress every 350 ms while held (the ±10 s buttons).
import { useEffect, useRef } from 'react';

import { useTheme } from '../../lib/theme';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { cn } from './cn';

type Variant = 'card' | 'bg' | 'accent' | 'glass';

interface Props {
  icon: IconName;
  label: string;
  onPress?: () => void;
  size?: 40 | 44 | 50 | 68;
  variant?: Variant;
  repeat?: boolean;
  disabled?: boolean;
  iconColor?: string;
  className?: string;
}

const ICON_SIZE = { 40: 20, 44: 22, 50: 26, 68: 34 } as const;
const BG: Record<Variant, string> = { card: 'bg-card', bg: 'bg-bg', accent: 'bg-accent', glass: 'bg-white/[0.14]' };

export function IconButton({ icon, label, onPress, size = 40, variant = 'card', repeat, disabled, iconColor, className }: Props) {
  const { colors } = useTheme();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const color = iconColor ?? (variant === 'accent' ? colors.onAccent : variant === 'glass' ? '#FFFFFF' : colors.fg);
  return (
    <PressableScale
      scaleTo={0.9}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      onLongPress={
        repeat && onPress
          ? () => {
              onPress();
              timer.current = setInterval(onPress, 350);
            }
          : undefined
      }
      delayLongPress={350}
      onPressOut={stop}
      className={cn('items-center justify-center rounded-full', BG[variant], disabled && 'opacity-30', className)}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    >
      <Icon name={icon} size={ICON_SIZE[size]} color={color} />
    </PressableScale>
  );
}
