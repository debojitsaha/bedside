// The no-look surface: tap = play/pause, swipe sideways = ±jump, drag up or
// down = volume (a step every 32 px), double-tap a side = ±jump there.
import { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';

import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { Text } from '../ui';

const SWIPE = 40;
const STEP = 32;
const DOUBLE_MS = 260;

interface Props {
  hint: string;
  onTap?: () => void;
  onSeek?: (direction: 1 | -1) => void;
  onVolume: (up: boolean) => void;
  /** True while a finger is down, so a parent can pause its own timers. */
  onActive?: (active: boolean) => void;
}

export function TouchArea({ hint, onTap, onSeek, onVolume, onActive }: Props) {
  const { colors } = useTheme();
  const haptics = useHaptics();
  const [width, setWidth] = useState(1);
  const live = useRef({ props: { onTap, onSeek, onVolume, onActive }, haptics, width });
  live.current = { props: { onTap, onSeek, onVolume, onActive }, haptics, width };
  const g = useRef({ axis: null as 'x' | 'y' | null, steps: 0, lastTap: 0, lastSide: 0, pending: null as ReturnType<typeof setTimeout> | null });

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        g.current.axis = null;
        g.current.steps = 0;
        live.current.props.onActive?.(true);
      },
      onPanResponderMove: (_e, m) => {
        const s = g.current;
        if (!s.axis && Math.max(Math.abs(m.dx), Math.abs(m.dy)) > 12) s.axis = Math.abs(m.dx) > Math.abs(m.dy) ? 'x' : 'y';
        if (s.axis !== 'y') return;
        const steps = Math.trunc(-m.dy / STEP);
        while (s.steps !== steps) {
          const up = steps > s.steps;
          s.steps += up ? 1 : -1;
          live.current.haptics.tick();
          live.current.props.onVolume(up);
        }
      },
      onPanResponderRelease: (e, m) => {
        const s = g.current;
        const { props, haptics, width: w } = live.current;
        props.onActive?.(false);
        if (s.axis === 'x' && Math.abs(m.dx) > SWIPE) {
          haptics.tick();
          props.onSeek?.(m.dx > 0 ? 1 : -1);
          return;
        }
        if (s.axis) return;
        // A tap: wait briefly to see whether it's the first half of a double-tap.
        const side = e.nativeEvent.locationX < w / 2 ? -1 : 1;
        const now = Date.now();
        if (s.pending && now - s.lastTap < DOUBLE_MS && side === s.lastSide && props.onSeek) {
          clearTimeout(s.pending);
          s.pending = null;
          haptics.tick();
          props.onSeek(side as 1 | -1);
          return;
        }
        s.lastTap = now;
        s.lastSide = side;
        if (!props.onTap) return;
        const run = () => {
          s.pending = null;
          live.current.haptics.thud();
          live.current.props.onTap?.();
        };
        if (!props.onSeek) return run();
        s.pending = setTimeout(run, DOUBLE_MS);
      },
      onPanResponderTerminate: () => live.current.props.onActive?.(false),
    }),
  ).current;

  return (
    <View
      className="min-h-[110px] flex-1 items-center justify-center gap-2 rounded-[32px] bg-card px-6"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" className="items-center gap-2">
        <Icon name="tap" size={30} color={colors.muted} />
        <Text size={13} tone="muted" className="text-center">
          {hint}
        </Text>
      </View>
    </View>
  );
}
