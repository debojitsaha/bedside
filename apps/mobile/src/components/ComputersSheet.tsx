// Computers: every paired computer (tap to switch, long-press to forget),
// Add a computer, and Reconnect / Disconnect for the active one.
import { router } from 'expo-router';
import { Alert, Platform, View } from 'react-native';

import { useConnection } from '../lib/connection';
import { useHaptics } from '../lib/settings';
import type { Computer } from '../lib/storage';
import { useTheme } from '../lib/theme';
import { Icon } from './Icon';
import { ListGroup, ListRow, Pill, Sheet } from './ui';

export function ComputersSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { tick } = useHaptics();
  const { status, computer, computers, online, connectTo, reconnect, disconnect, forget } = useConnection();

  const statusOf = (c: Computer): { text: string; tone: 'good' | 'muted' | 'bad' } => {
    if (computer?.fp === c.fp) {
      if (status === 'connected') return { text: 'Connected', tone: 'good' };
      if (status === 'connecting') return { text: 'Connecting…', tone: 'muted' };
      return { text: 'Offline', tone: 'bad' };
    }
    if (online[c.fp] === true) return { text: 'Online · tap to switch', tone: 'muted' };
    if (online[c.fp] === false) return { text: 'Offline', tone: 'muted' };
    return { text: 'Tap to switch', tone: 'muted' };
  };

  const confirmForget = (c: Computer) => {
    const go = () => forget(c.fp);
    if (Platform.OS === 'web') return go();
    Alert.alert(`Forget ${c.name}?`, 'You can pair it again from the Bedside menu on that computer.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Computers">
      <ListGroup inset>
        {computers.map((c) => {
          const active = computer?.fp === c.fp;
          const st = statusOf(c);
          return (
            <ListRow
              key={c.fp}
              icon={c.os === 'windows' ? 'monitor' : 'laptop'}
              label={c.name}
              detail={st.text}
              detailTone={st.tone}
              right={active ? <Icon name="check" size={22} color={colors.accent} /> : undefined}
              onPress={() => {
                tick();
                if (!active) connectTo(c.fp);
                onClose();
              }}
              onLongPress={() => confirmForget(c)}
            />
          );
        })}
        <ListRow
          icon="add"
          label="Add a computer"
          tone="accent"
          onPress={() => {
            onClose();
            router.push('/pair');
          }}
        />
      </ListGroup>
      {computer ? (
        <View className="mt-4 flex-row gap-2.5">
          <View className="flex-1">
            <Pill className="w-full" label="Reconnect" icon="refresh" inset onPress={() => (tick(), reconnect(), onClose())} />
          </View>
          <View className="flex-1">
            <Pill className="w-full" label="Disconnect" icon="unplug" tone="bad" inset onPress={() => (tick(), disconnect(), onClose())} />
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}
