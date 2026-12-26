// Sleep timer (spec screen 14). The timer runs on the computer, so it keeps
// going when the phone locks: at the end it pauses, fades the volume over the
// last minute and sleeps the display.
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useConnection } from '../../lib/connectionContext';
import { activeSession } from '../../lib/effects';
import { useHaptics } from '../../lib/settings';
import { minutesLabel, useSleepLeft } from '../../lib/sleep';
import { Button, Sheet, Text } from '../ui';
import { Choice } from './Choice';
import { SheetTitle } from './SheetTitle';

const OPTIONS = [
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 45, label: '45 min' },
  { minutes: 60, label: '1 hour' },
] as const;

type Pick = number | 'episode';

function startLabel(p: Pick) {
  if (p === 'episode') return 'Start, end of this episode';
  return p === 60 ? 'Start 1 hour' : `Start ${p} minutes`;
}

export function SleepSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { send, sessions } = useConnection();
  const { tick, thud } = useHaptics();
  const left = useSleepLeft();
  const session = activeSession(sessions);
  // While a timer runs nothing is picked, so the button cancels it; picking a time replaces it.
  const [pick, setPick] = useState<Pick | null>(left.running ? null : 30);
  useEffect(() => {
    if (visible) setPick(left.running ? null : 30);
    // Only when the sheet opens.
  }, [visible]);

  const choose = (p: Pick) => {
    tick();
    setPick(p);
  };

  const start = () => {
    if (pick == null) return;
    thud();
    if (pick === 'episode') send({ t: 'sleep', end_of_episode: true, session: session?.id });
    else send({ t: 'sleep', minutes: pick });
    onClose();
  };

  const cancel = () => {
    thud();
    send({ t: 'sleep', cancel: true });
    onClose();
  };

  const cancelLabel = left.endOfEpisode
    ? 'Cancel timer, ends with this episode'
    : `Cancel timer, ${minutesLabel(left.minutes ?? 0)} left`;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle icon="timer" title="Sleep timer" />
      <View className="flex-row gap-2">
        {OPTIONS.map((o) => (
          <Choice key={o.minutes} grow label={o.label} active={pick === o.minutes} onPress={() => choose(o.minutes)} />
        ))}
      </View>
      {session ? (
        <Choice className="mt-2.5 w-full" icon="flag" label="End of this episode" active={pick === 'episode'} onPress={() => choose('episode')} />
      ) : null}
      <Text size={13} tone="muted" className="mb-5 mt-4">
        Then pause, fade the volume over the last minute and sleep the display
      </Text>
      {pick == null && left.running ? (
        <Button label={cancelLabel} onPress={cancel} />
      ) : (
        <Button label={startLabel(pick ?? 30)} onPress={start} />
      )}
    </Sheet>
  );
}
