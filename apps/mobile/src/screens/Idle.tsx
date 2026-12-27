// Connected, nothing playing. Volume swipes still work, and (when the
// computer can open sites) a row starts a search on Netflix, YouTube or Prime.
import { useState } from 'react';
import { View } from 'react-native';

import { Icon } from '../components/Icon';
import { RemoteHeader } from '../components/remote/Header';
import { TouchArea } from '../components/remote/TouchArea';
import { PressableScale } from '../components/motion/PressableScale';
import { SearchSheet } from '../components/sheets/SearchSheet';
import { StateView } from '../components/StateView';
import { Card, cn, Screen, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { demo } from '../lib/demo';
import { useHaptics } from '../lib/settings';
import { useVolumeControl } from '../lib/volume';
import { useTheme } from '../lib/theme';

export function Idle({ onPill }: { onPill: () => void }) {
  const { colors } = useTheme();
  const { computer, extension, features } = useConnection();
  const volume = useVolumeControl();
  const { tick } = useHaptics();
  const [search, setSearch] = useState(demo?.screen === 'search');
  const name = computer?.name ?? 'your computer';
  return (
    <Screen>
      <RemoteHeader name={name} dot="good" onPill={onPill} />
      <StateView
        className="mt-10"
        icon="popcorn"
        iconColor={colors.accent}
        title="Nothing playing"
        body={`Start something on ${name} and it shows up here`}
      />
      {extension ? (
        <Card className="mt-8 flex-row items-center gap-3 px-4 py-[13px]">
          <Icon name="puzzle" size={22} color={colors.accent} />
          <Text weight={600} className="flex-1">
            Browser extension
          </Text>
          <Text tone={extension.connected ? 'good' : 'muted'} weight={500}>
            {extension.connected ? 'Connected' : 'Not connected'}
          </Text>
        </Card>
      ) : null}
      {features.includes('open') ? (
        <PressableScale
          scaleTo={0.98}
          accessibilityRole="button"
          onPress={() => (tick(), setSearch(true))}
          className={cn(extension ? 'mt-2.5' : 'mt-8', 'w-full flex-row items-center gap-3 rounded-[24px] bg-card px-4 py-[13px]')}
        >
          <Icon name="search" size={22} color={colors.accent} />
          <Text weight={600} className="flex-1" numberOfLines={1}>
            Search Netflix, YouTube or Prime
          </Text>
          <Icon name="right" size={20} color={colors.muted} />
        </PressableScale>
      ) : null}
      <View className="mt-4 flex-1">
        <TouchArea hint="Volume swipes still work here" onVolume={volume.step} />
      </View>
      <SearchSheet visible={search} onClose={() => setSearch(false)} />
    </Screen>
  );
}
