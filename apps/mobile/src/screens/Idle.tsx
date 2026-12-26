// Connected, nothing playing. Volume swipes still work.
import { View } from 'react-native';

import { Icon } from '../components/Icon';
import { RemoteHeader } from '../components/remote/Header';
import { TouchArea } from '../components/remote/TouchArea';
import { StateView } from '../components/StateView';
import { Card, Screen, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { useRemote } from '../lib/remote';
import { useTheme } from '../lib/theme';

export function Idle({ onPill }: { onPill: () => void }) {
  const { colors } = useTheme();
  const { computer, extension } = useConnection();
  const remote = useRemote(undefined);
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
      <View className="mt-4 flex-1">
        <TouchArea hint="Volume swipes still work here" onVolume={remote.volume} />
      </View>
    </Screen>
  );
}
