// Playback speed (cap `speed`): six choices, the current one in accent.
import { View } from 'react-native';

import type { SessionState } from '@bedside/protocol';
import { useConnection } from '../../lib/connectionContext';
import { useHaptics } from '../../lib/settings';
import { Sheet } from '../ui';
import { Choice } from './Choice';
import { SheetTitle } from './SheetTitle';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export const speedLabel = (v: number) => `${v}×`;

export function SpeedSheet({ session, visible, onClose }: { session: SessionState; visible: boolean; onClose: () => void }) {
  const { send } = useConnection();
  const { tick } = useHaptics();
  const current = session.speed ?? 1;
  const pick = (v: number) => {
    tick();
    send({ t: 'media', session: session.id, action: 'set_speed', value: v });
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle icon="speed" title="Speed" />
      {[SPEEDS.slice(0, 3), SPEEDS.slice(3)].map((row, i) => (
        <View key={i} className={i ? 'mt-2.5 flex-row gap-2' : 'flex-row gap-2'}>
          {row.map((v) => (
            <Choice key={v} grow label={speedLabel(v)} active={Math.abs(current - v) < 0.01} onPress={() => pick(v)} />
          ))}
        </View>
      ))}
    </Sheet>
  );
}
