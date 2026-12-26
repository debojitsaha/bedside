// The app's main screen picks itself from the connection: Welcome, the remote,
// Nothing playing, Offline, or one of the in-between states. The states
// crossfade with a small rise (a plain fade with Reduce Motion); while the
// connection opens and until the first state frame arrives, a shimmering
// skeleton of the remote stands in. The Computers sheet and the once-only
// gesture guide sit on top.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { ComputersSheet } from '../components/ComputersSheet';
import { GestureGuide } from '../components/GestureGuide';
import { Icon } from '../components/Icon';
import { enterState, exitState, ProgressRing, Skeleton } from '../components/motion';
import { RemoteFrame } from '../components/remote/RemoteFrame';
import { RemoteHeader } from '../components/remote/Header';
import { StateView } from '../components/StateView';
import { Button, Screen, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { onSwitchRequest } from '../lib/deepActions';
import { useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';
import { Idle } from './Idle';
import { Offline } from './Offline';
import { Remote } from './Remote';
import { Welcome } from './Welcome';

type Kind = 'welcome' | 'unsupported' | 'chooser' | 'connecting' | 'remote' | 'idle' | 'offline';

/** The remote's layout in shimmer blocks, with a spinner and "Connecting to …" in the touch area. */
function Connecting({ onPill }: { onPill: () => void }) {
  const { colors } = useTheme();
  const { computer } = useConnection();
  const name = computer?.name ?? 'your computer';
  return (
    <Screen>
      {computer ? <RemoteHeader name={computer.name} dot="muted" onPill={onPill} /> : null}
      <Skeleton height={140} radius={28} />
      <View className="mt-3.5 gap-2">
        <Skeleton width="62%" height={20} radius={10} />
        <Skeleton width="40%" height={13} radius={7} />
      </View>
      <View className="mt-5">
        <Skeleton height={8} />
        <View className="mt-3 flex-row justify-between">
          <Skeleton width={36} height={10} />
          <Skeleton width={36} height={10} />
        </View>
      </View>
      <View className="my-4 flex-row items-center justify-center gap-5">
        <Skeleton width={50} height={50} />
        <Skeleton width={68} height={68} />
        <Skeleton width={50} height={50} />
      </View>
      <View className="mb-3 flex-row gap-2.5">
        <Skeleton height={44} style={{ flex: 1 }} />
        <Skeleton height={44} style={{ flex: 1 }} />
      </View>
      <View className="flex-1 items-center justify-center rounded-[32px] bg-card">
        <ProgressRing indeterminate size={64} stroke={4}>
          <Icon name="laptop" size={28} color={colors.accent} />
        </ProgressRing>
        <Text weight={600} className="mt-4 px-6 text-center" accessibilityLiveRegion="polite">
          Connecting to {name}…
        </Text>
        <Text size={13} tone="muted" className="mt-1">
          This takes a second.
        </Text>
      </View>
      <Skeleton height={44} className="mt-3" />
    </Screen>
  );
}

function Chooser({ onPill }: { onPill: () => void }) {
  const { colors } = useTheme();
  const { computer } = useConnection();
  return (
    <Screen>
      {computer ? <RemoteHeader name={computer.name} dot="muted" onPill={onPill} /> : null}
      <View className="flex-1 justify-center">
        <StateView icon="laptop" iconColor={colors.accent} title="Not connected" body="Pick which computer to control.">
          <View className="mt-6 w-full">
            <Button label="Choose a computer" onPress={onPill} />
          </View>
        </StateView>
      </View>
    </Screen>
  );
}

export function Home({ sheetOpen = false }: { sheetOpen?: boolean }) {
  const { colors } = useTheme();
  const { status, sessions, synced } = useConnection();
  const { guideSeen, set } = useSettings();
  const reduced = useReducedMotion();
  const [sheet, setSheet] = useState(sheetOpen);
  const openSheet = () => setSheet(true);
  // "Switch computer" from a quick action or bedside://do/switch.
  useEffect(() => onSwitchRequest(() => setSheet(true)), []);

  const connected = status === 'connected';
  const kind: Kind =
    status === 'unpaired'
      ? 'welcome'
      : status === 'unsupported'
        ? 'unsupported'
        : status === 'offline'
          ? 'offline'
          : status === 'idle'
            ? 'chooser'
            : connected && synced !== false
              ? sessions.length
                ? 'remote'
                : 'idle'
              : 'connecting';
  const guide = (kind === 'remote' || kind === 'idle') && !guideSeen;

  // The remote dims behind the guide and brightens when it's dismissed.
  const veil = useSharedValue(guide ? 0.28 : 1);
  useEffect(() => {
    veil.value = withTiming(guide ? 0.28 : 1, { duration: 260 });
  }, [guide, veil]);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));

  let body;
  switch (kind) {
    case 'welcome':
      body = <Welcome />;
      break;
    case 'unsupported':
      body = (
        <Screen className="justify-center">
          <StateView icon="info" iconColor={colors.accent} title="This phone isn't supported yet" body="Bedside runs on iPhone and Android." />
        </Screen>
      );
      break;
    case 'chooser':
      body = <Chooser onPill={openSheet} />;
      break;
    case 'connecting':
      body = <Connecting onPill={openSheet} />;
      break;
    case 'offline':
      body = <Offline onPill={openSheet} />;
      break;
    default:
      body = (
        <RemoteFrame dimEnabled={!guide && !sheet}>
          <Animated.View style={[{ flex: 1 }, veilStyle]} pointerEvents={guide ? 'none' : 'auto'}>
            {kind === 'remote' ? <Remote onPill={openSheet} /> : <Idle onPill={openSheet} />}
          </Animated.View>
        </RemoteFrame>
      );
  }

  return (
    <View className="flex-1 bg-bg">
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={kind} style={{ flex: 1 }} entering={enterState(reduced)} exiting={exitState(reduced)}>
          {body}
        </Animated.View>
      </LayoutAnimationConfig>
      {kind !== 'welcome' && kind !== 'unsupported' ? (
        <>
          <GestureGuide visible={guide} onDone={() => set({ guideSeen: true })} />
          <ComputersSheet visible={sheet && !guide} onClose={() => setSheet(false)} />
        </>
      ) : null}
    </View>
  );
}
