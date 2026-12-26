// The chosen computer can't be reached; the connection keeps retrying.
import { View } from 'react-native';

import { RemoteHeader } from '../components/remote/Header';
import { StateView } from '../components/StateView';
import { Button, Screen } from '../components/ui';
import { useConnection } from '../lib/connection';
import { BAD } from '../lib/themes';

export function Offline({ onPill }: { onPill: () => void }) {
  const { computer, error, reconnect } = useConnection();
  const name = computer?.name ?? 'your computer';
  return (
    <Screen>
      <RemoteHeader name={name} dot="bad" onPill={onPill} />
      <View className="flex-1 justify-center">
        <StateView
          icon="wifioff"
          iconColor={BAD}
          circleColor="rgba(255,69,58,0.14)"
          title={`Can't reach ${name}`}
          body={error ?? 'It may be asleep or on another Wi-Fi. Trying again every few seconds.'}
        />
      </View>
      <View className="gap-2.5">
        <Button label="Reconnect now" icon="refresh" onPress={reconnect} />
        <Button label="Switch computer" variant="secondary" onPress={onPill} />
      </View>
    </Screen>
  );
}
