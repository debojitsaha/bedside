// Volume pill: down (hold to mute) · a slider · up. Drag or tap the track to
// set the level: a thumb in the text colour appears while dragging, the level
// shows at once, a tick every 10 %. The controller sends at most 8 levels a
// second and the final one on release. Agents without the volume feature get
// no slider (they can't take a level): the buttons send the media keys.
// The bar shows the computer's real volume: a skeleton until its first report
// (never a made-up level), and while it's muted the down button turns into the
// mute icon in accent and the slider dims. Hold down to mute: it flips at once
// and holds until a report agrees (2 s at most, then the computer's word wins).
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useVolume } from '../../lib/connection';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import type { VolumeControl } from '../../lib/volume';
import { Icon } from '../Icon';
import { Skeleton, SPRING_PRESS, SPRING_SNAP } from '../motion';
import { Text } from '../ui';

const STRIP = 40;
const THUMB = 18;
/** A mute guess shows for at most this long without the computer agreeing. */
const MUTE_HOLD_MS = 2000;

function Slider({ control, muted, level, onStart }: { control: VolumeControl; muted: boolean; level: number; onStart: () => void }) {
  const { colors } = useTheme();
  const haptics = useHaptics();
  const width = useSharedValue(1);
  const active = useSharedValue(0);
  const live = useRef({ control, haptics, onStart });
  live.current = { control, haptics, onStart };
  const g = useRef({ startX: 0, decile: -1 });

  const apply = (x: number, final: boolean) => {
    const { control: c, haptics: h } = live.current;
    const l = Math.min(100, Math.max(0, (x / width.value) * 100));
    const d = Math.min(10, Math.floor(l / 10));
    if (d !== g.current.decile) {
      h.tick();
      g.current.decile = d;
    }
    c.setLevel(l, final);
  };
  const end = (dx: number) => {
    apply(g.current.startX + dx, true);
    g.current.decile = -1;
    active.value = withSpring(0, SPRING_SNAP);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        g.current.startX = e.nativeEvent.locationX;
        active.value = withSpring(1, SPRING_PRESS);
        live.current.onStart();
        apply(g.current.startX, false);
      },
      onPanResponderMove: (_e, m) => apply(g.current.startX + m.dx, false),
      onPanResponderRelease: (_e, m) => end(m.dx),
      onPanResponderTerminate: (_e, m) => end(m.dx),
    }),
  ).current;

  const shown = control.level;
  const track = useAnimatedStyle(() => ({ height: 6 + 2 * active.value }));
  const fill = useAnimatedStyle(() => ({ width: (shown.value / 100) * width.value }));
  const thumb = useAnimatedStyle(() => ({
    opacity: active.value,
    left: (shown.value / 100) * width.value - THUMB / 2,
    transform: [{ scale: 0.4 + 0.6 * active.value }],
  }));

  return (
    <View
      className="mx-2 flex-1 justify-center"
      style={{ height: STRIP, opacity: muted ? 0.45 : 1 }}
      onLayout={(e) => {
        width.value = Math.max(1, e.nativeEvent.layout.width);
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Volume"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(level), text: muted ? 'Muted' : undefined }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => control.step(e.nativeEvent.actionName === 'increment')}
      {...responder.panHandlers}
    >
      <Animated.View pointerEvents="none" style={[{ overflow: 'hidden', borderRadius: 999, backgroundColor: colors.line }, track]}>
        <Animated.View style={[{ height: '100%', backgroundColor: muted ? colors.muted : colors.accent }, fill]} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', top: (STRIP - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: colors.fg },
          thumb,
        ]}
      />
    </View>
  );
}

export function VolumeBar({ control }: { control: VolumeControl }) {
  const { colors } = useTheme();
  const { tick, thud } = useHaptics();
  const volume = useVolume();
  // Mute shows at once and holds until a report agrees, or MUTE_HOLD_MS. With
  // no report yet (or no volume feature) the state is unknown: no guess.
  const [guess, setGuess] = useState<{ muted: boolean; until: number } | null>(null);
  useEffect(() => {
    if (!guess) return;
    if (volume?.muted === guess.muted) {
      setGuess(null);
      return;
    }
    const t = setTimeout(() => setGuess(null), Math.max(0, guess.until - Date.now()));
    return () => clearTimeout(t);
  }, [guess, volume]);
  const muted = guess?.muted ?? volume?.muted ?? false;
  const guessMuted = (m: boolean) => setGuess({ muted: m, until: Date.now() + MUTE_HOLD_MS });
  // Feature on, first report not in yet: a skeleton, not a fake level.
  const waiting = control.canSet && volume == null;
  const slider = control.canSet && volume != null;
  // A level unmutes on the computer, like the volume keys going up.
  const unmute = () => {
    if (slider && muted) guessMuted(false);
  };

  const button = (up: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={up ? 'Volume up' : muted ? 'Volume down, muted' : 'Volume down'}
      accessibilityHint={up ? undefined : 'Hold to mute'}
      hitSlop={8}
      onPress={() => {
        tick();
        unmute();
        control.step(up);
      }}
      onLongPress={
        up
          ? undefined
          : () => {
              thud();
              if (volume != null) guessMuted(!muted);
              control.mute();
            }
      }
      delayLongPress={450}
      className="items-center justify-center active:opacity-60"
      style={{ width: 40, height: 40, borderRadius: 20 }}
    >
      <Icon name={up ? 'vu' : muted ? 'mute' : 'vd'} size={22} color={!up && muted ? colors.accent : colors.fg} />
    </Pressable>
  );

  return (
    <View className="mt-3 flex-row items-center rounded-full bg-card px-1.5 py-1">
      {button(false)}
      {slider ? (
        <Slider control={control} muted={muted} level={volume.level} onStart={unmute} />
      ) : waiting ? (
        <View className="mx-2 flex-1 justify-center" style={{ height: STRIP }} accessibilityLabel="Volume, loading">
          <Skeleton height={6} />
        </View>
      ) : (
        <Text size={13} tone="muted" className="flex-1 text-center">
          {muted ? 'Muted' : 'Volume'}
        </Text>
      )}
      {button(true)}
    </View>
  );
}
