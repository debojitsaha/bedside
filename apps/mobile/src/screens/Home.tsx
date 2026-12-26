// The app's main screen picks itself from the connection: Welcome, the remote,
// Nothing playing, Offline, or one of the in-between states. The Computers
// sheet and the once-only gesture guide sit on top.
import { useState } from 'react';
import { View } from 'react-native';

import { ComputersSheet } from '../components/ComputersSheet';
import { GestureGuide } from '../components/GestureGuide';
import { RemoteFrame } from '../components/remote/RemoteFrame';
import { RemoteHeader } from '../components/remote/Header';
import { StateView } from '../components/StateView';
import { Button, Screen } from '../components/ui';
import { useConnection } from '../lib/connection';
import { useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';
import { Idle } from './Idle';
import { Offline } from './Offline';
import { Remote } from './Remote';
import { Welcome } from './Welcome';

function Waiting({ onPill, chooser }: { onPill: () => void; chooser?: boolean }) {
  const { colors } = useTheme();
  const { computer } = useConnection();
  return (
    <Screen>
      {computer ? <RemoteHeader name={computer.name} dot="muted" onPill={onPill} /> : null}
      <View className="flex-1 justify-center">
        {chooser ? (
          <StateView icon="laptop" iconColor={colors.accent} title="Not connected" body="Pick which computer to control.">
            <View className="mt-6 w-full">
              <Button label="Choose a computer" onPress={onPill} />
            </View>
          </StateView>
        ) : (
          <StateView icon="laptop" iconColor={colors.accent} title={`Connecting to ${computer?.name ?? 'your computer'}…`} body="This takes a second." />
        )}
      </View>
    </Screen>
  );
}

export function Home({ sheetOpen = false }: { sheetOpen?: boolean }) {
  const { colors } = useTheme();
  const { status, sessions } = useConnection();
  const { guideSeen, set } = useSettings();
  const [sheet, setSheet] = useState(sheetOpen);
  const openSheet = () => setSheet(true);

  if (status === 'unpaired') return <Welcome />;
  if (status === 'unsupported') {
    return (
      <Screen className="justify-center">
        <StateView icon="info" iconColor={colors.accent} title="This phone isn't supported yet" body="Bedside runs on iPhone and Android." />
      </Screen>
    );
  }

  const connected = status === 'connected';
  const guide = connected && !guideSeen;
  let body;
  if (connected) body = sessions.length ? <Remote onPill={openSheet} /> : <Idle onPill={openSheet} />;
  else if (status === 'offline') body = <Offline onPill={openSheet} />;
  else body = <Waiting onPill={openSheet} chooser={status === 'idle'} />;

  return (
    <View className="flex-1 bg-bg">
      {connected ? (
        <RemoteFrame dimEnabled={!guide && !sheet}>
          <View className="flex-1" style={{ opacity: guide ? 0.28 : 1 }} pointerEvents={guide ? 'none' : 'auto'}>
            {body}
          </View>
        </RemoteFrame>
      ) : (
        body
      )}
      <GestureGuide visible={guide} onDone={() => set({ guideSeen: true })} />
      <ComputersSheet visible={sheet && !guide} onClose={() => setSheet(false)} />
    </View>
  );
}
