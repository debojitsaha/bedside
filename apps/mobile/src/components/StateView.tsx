// The big circle + title + one line used by Nothing playing, Offline and the
// other in-between states. The circle settles in with a small spring and the
// text fades up after it (fades only with Reduce Motion).
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Icon, type IconName } from './Icon';
import { STILL } from './motion/presets';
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
  const reduced = useReducedMotion();
  const pop = reduced ? FadeIn.duration(200) : ZoomIn.springify().damping(14).stiffness(180).withInitialValues({ transform: [{ scale: 0.8 }] });
  const rise = (reduced ? FadeIn.delay(80) : FadeInDown.delay(80)).duration(260).reduceMotion(ReduceMotion.Never);
  return (
    <View className={cn('items-center', className)}>
      <Animated.View entering={STILL ? undefined : pop.reduceMotion(ReduceMotion.Never)}>
        <Circle size={96} className={cn('mb-5', !circleColor && circle)} style={circleColor ? { backgroundColor: circleColor } : undefined}>
          <Icon name={icon} size={44} color={iconColor} />
        </Circle>
      </Animated.View>
      <Animated.View entering={STILL ? undefined : rise} style={{ alignItems: 'center' }}>
        <Text size={20} weight={700} className="text-center">
          {title}
        </Text>
        <Text tone="muted" className="mt-1.5 px-4 text-center">
          {body}
        </Text>
      </Animated.View>
      {children}
    </View>
  );
}
