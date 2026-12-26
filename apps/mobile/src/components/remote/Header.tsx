// Remote header: the computer pill (status dot, name, chevron → Computers
// sheet), the sleep timer (a circle, or a chip with the minutes left while one
// runs) and the settings circle.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useConnection } from '../../lib/connectionContext';
import { demo } from '../../lib/demo';
import { useHaptics } from '../../lib/settings';
import { minutesLabel, useSleepLeft } from '../../lib/sleep';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { SleepSheet } from '../sheets/SleepSheet';
import { Circle, IconButton, Text } from '../ui';

export type Dot = 'good' | 'bad' | 'muted';

function SleepTimer() {
  const { colors } = useTheme();
  const { tick } = useHaptics();
  const left = useSleepLeft();
  const [open, setOpen] = useState(demo?.screen === 'sleep');
  const show = () => {
    tick();
    setOpen(true);
  };
  return (
    <>
      {left.running ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={left.endOfEpisode ? 'Sleep timer, ends with this episode' : `Sleep timer, ${minutesLabel(left.minutes ?? 0)} left`}
          onPress={show}
          className="flex-row items-center gap-1.5 rounded-full bg-card py-2.5 pl-3 pr-3.5"
        >
          <Icon name="timer" size={18} color={colors.accent} />
          <Text weight={600} tabular numberOfLines={1}>
            {left.endOfEpisode && !left.minutes ? 'Episode' : minutesLabel(left.minutes ?? 0)}
          </Text>
        </PressableScale>
      ) : (
        <IconButton icon="timer" label="Sleep timer" onPress={show} />
      )}
      <SleepSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function RemoteHeader({ name, dot, onPill }: { name: string; dot: Dot; onPill: () => void }) {
  const { colors } = useTheme();
  const { status, features } = useConnection();
  const dotColor = dot === 'good' ? colors.good : dot === 'bad' ? colors.bad : colors.muted;
  const sleep = status === 'connected' && features.includes('sleep');
  return (
    <View className="mb-3.5 flex-row items-center justify-between gap-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}. Switch computer`}
        onPress={onPill}
        className="shrink flex-row items-center gap-2 rounded-full bg-card py-2.5 pl-3.5 pr-3 active:opacity-70"
      >
        <Circle size={8} style={{ backgroundColor: dotColor }} />
        <Text weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
          {name}
        </Text>
        <Icon name="chev" size={18} color={colors.muted} />
      </Pressable>
      <View className="flex-row items-center gap-2.5">
        {sleep ? <SleepTimer /> : null}
        <IconButton icon="gear" label="Settings" onPress={() => router.push('/settings')} />
      </View>
    </View>
  );
}
