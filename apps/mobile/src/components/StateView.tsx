// The big circle + title + one line used by Nothing playing, Offline and the
// other in-between states.
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { Circle, cn, Text } from './ui';

interface Props {
  icon: IconName;
  iconColor: string;
  /** Circle background class, e.g. "bg-card". */
  circle?: string;
  circleColor?: string;
  title: string;
  body: string;
  className?: string;
  children?: ReactNode;
}

export function StateView({ icon, iconColor, circle = 'bg-card', circleColor, title, body, className, children }: Props) {
  return (
    <View className={cn('items-center', className)}>
      <Circle size={96} className={cn('mb-5', !circleColor && circle)} style={circleColor ? { backgroundColor: circleColor } : undefined}>
        <Icon name={icon} size={44} color={iconColor} />
      </Circle>
      <Text size={20} weight={700} className="text-center">
        {title}
      </Text>
      <Text tone="muted" className="mt-1.5 px-4 text-center">
        {body}
      </Text>
      {children}
    </View>
  );
}
