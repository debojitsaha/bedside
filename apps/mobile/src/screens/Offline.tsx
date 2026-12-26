// The chosen computer can't be reached; the connection keeps retrying. When
// its MAC addresses are known, a button sends a Wake-on-LAN packet.
import { View } from 'react-native';

import { RemoteHeader } from '../components/remote/Header';
import { StateView } from '../components/StateView';
import { Button, Screen } from '../components/ui';
import { useConnection } from '../lib/connection';
import { BAD } from '../lib/themes';
import { canWake, useWake } from '../lib/wake';

export function Offline({ onPill }: { onPill: () => void }) {
  const { computer, error, reconnect } = useConnection();
  const wake = useWake();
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
        {canWake(computer) ? <Button label={`Wake ${name}`} icon="power" variant="secondary" onPress={() => wake(computer)} /> : null}
        <Button label="Switch computer" variant="secondary" onPress={onPill} />
      </View>
    </Screen>
  );
}
