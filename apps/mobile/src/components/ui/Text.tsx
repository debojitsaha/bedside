// Text in Plus Jakarta Sans. Weight picks the font file (custom fonts don't
// synthesise weights well on Android), size and tone keep the type scale in one place.
import { Platform, Text as RNText, type TextProps } from 'react-native';

import { cn } from './cn';

export const FONT = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold',
} as const;

export type Weight = keyof typeof FONT;
export type Tone = 'fg' | 'muted' | 'accent' | 'on-accent' | 'bg' | 'good' | 'bad' | 'white';

const TONE: Record<Tone, string> = {
  fg: 'text-fg',
  muted: 'text-muted',
  accent: 'text-accent',
  'on-accent': 'text-on-accent',
  bg: 'text-bg',
  good: 'text-good',
  bad: 'text-bad',
  white: 'text-white',
};

export interface Props extends TextProps {
  size?: number;
  weight?: Weight;
  tone?: Tone;
  /** Digits of equal width (times, codes). */
  tabular?: boolean;
  /** Badge / group label style: uppercase with 0.06em tracking. */
  caps?: boolean;
  className?: string;
}

export function Text({ size = 14, weight = 400, tone = 'fg', tabular, caps, className, style, children, ...props }: Props) {
  return (
    <RNText
      className={cn(TONE[tone], className)}
      style={[
        {
          // The web build adds a fallback stack and the weight, so a browser that can't load the font still looks right.
          ...(Platform.OS === 'web'
            ? { fontFamily: `"Plus Jakarta Sans", ${FONT[weight]}, system-ui, sans-serif`, fontWeight: String(weight) as '400' }
            : { fontFamily: FONT[weight] }),
          fontSize: size,
          lineHeight: Math.round(size * 1.35),
          ...(tabular && { fontVariant: ['tabular-nums'] }),
          ...(caps && { letterSpacing: size * 0.06, textTransform: 'uppercase' }),
        },
        style,
      ]}
      {...props}
    >
      {children}
    </RNText>
  );
}
