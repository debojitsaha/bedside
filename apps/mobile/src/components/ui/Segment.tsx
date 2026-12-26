// Segmented control: a pill track with the chosen option as an accent pill.
import { Pressable, View } from 'react-native';

import { cn } from './cn';
import { Text } from './Text';

interface Props<T extends string | number> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** On a card surface: track in bg. */
  inset?: boolean;
  small?: boolean;
}

export function Segment<T extends string | number>({ options, value, onChange, inset, small }: Props<T>) {
  return (
    <View accessibilityRole="tablist" className={cn('flex-row rounded-full p-1', inset ? 'bg-bg' : 'bg-card')}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={cn('flex-1 items-center rounded-full', small ? 'py-2' : 'py-2.5', on && 'bg-accent')}
          >
            <Text size={small ? 13 : 14} weight={600} tone={on ? 'on-accent' : 'fg'} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
