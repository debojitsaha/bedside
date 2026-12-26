// Timeline: 8-high pill track, accent fill, a 16 thumb in the text color that
// springs to 22 while dragging with the time in a bubble above. One seek goes
// out on release. Everything moves on the UI thread: between state updates
// the position glides linearly, the drag writes shared values, and the time
// labels are set natively only when their text changes (no re-render per frame).
import { useEffect, useRef } from 'react';
import { PanResponder, Platform, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  setNativeProps,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { fmt } from '../../lib/format';
import { useTheme } from '../../lib/theme';
import { SPRING_PRESS, SPRING_SNAP } from '../motion';
import { FONT } from '../ui/Text';

/** fmt() as a worklet. */
function fmtW(ms: number): string {
  'worklet';
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = sec < 10 ? `0${sec}` : `${sec}`;
  return h > 0 ? `${h}:${m < 10 ? `0${m}` : m}:${ss}` : `${m}:${ss}`;
}

const IS_WEB = Platform.OS === 'web';
const TRACK_Y = 16; // centre of the 8-high track inside the 12-padded touch strip

export function Scrubber({
  position,
  duration,
  enabled,
  onSeek,
}: {
  position: number;
  duration: number;
  enabled: boolean;
  onSeek: (ms: number) => void;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const width = useSharedValue(1);
  const dur = useSharedValue(duration);
  const pos = useSharedValue(position);
  const drag = useSharedValue(-1);
  const active = useSharedValue(0);
  const last = useRef(position);
  /** A seek just sent: hold the thumb there until the computer catches up. */
  const pending = useRef<{ ms: number; until: number } | null>(null);
  const live = useRef({ duration, enabled, onSeek, startX: 0 });
  live.current = { ...live.current, duration, enabled, onSeek };

  useEffect(() => {
    dur.value = duration;
  }, [duration, dur]);

  useEffect(() => {
    const p = pending.current;
    if (p) {
      if (Math.abs(position - p.ms) > 2500 && Date.now() < p.until) return;
      pending.current = null;
    }
    const step = position - last.current;
    last.current = position;
    if (drag.value >= 0) return;
    // Small forward steps are playback: glide to the new spot over the next
    // update interval so the thumb never stops. Anything else is a jump.
    pos.value =
      step > 0 && step <= 1500 && !reduced
        ? withTiming(position, { duration: 500, easing: Easing.linear })
        : withTiming(position, { duration: reduced ? 0 : 220, easing: Easing.out(Easing.cubic) });
  }, [position, reduced, pos, drag]);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.enabled && live.current.duration > 0,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const w = width.value;
        live.current.startX = e.nativeEvent.locationX;
        drag.value = (Math.min(w, Math.max(0, live.current.startX)) / w) * live.current.duration;
        active.value = withSpring(1, SPRING_PRESS);
      },
      onPanResponderMove: (_e, g) => {
        const w = width.value;
        const x = Math.min(w, Math.max(0, live.current.startX + g.dx));
        drag.value = (x / w) * live.current.duration;
      },
      onPanResponderRelease: () => {
        const ms = Math.round(drag.value);
        if (ms >= 0) {
          live.current.onSeek(ms);
          pending.current = { ms, until: Date.now() + 1500 };
          pos.value = ms;
        }
        drag.value = -1;
        active.value = withSpring(0, SPRING_SNAP);
      },
      onPanResponderTerminate: () => {
        drag.value = -1;
        active.value = withSpring(0, SPRING_SNAP);
      },
    }),
  ).current;

  const frac = () => {
    'worklet';
    const shown = drag.value >= 0 ? drag.value : pos.value;
    return dur.value > 0 ? Math.min(1, Math.max(0, shown / dur.value)) : 0;
  };

  const fill = useAnimatedStyle(() => ({ width: frac() * width.value }));
  const thumb = useAnimatedStyle(() => {
    const size = 16 + 6 * active.value;
    const x = frac() * width.value;
    return { width: size, height: size, borderRadius: size / 2, left: x - size / 2, top: TRACK_Y - size / 2 };
  });
  const bubble = useAnimatedStyle(() => ({
    opacity: active.value,
    left: frac() * width.value - 40,
    transform: [{ translateY: (1 - active.value) * 8 }, { scale: 0.85 + 0.15 * active.value }],
  }));

  // Labels: set natively when the text changes.
  const bubbleRef = useAnimatedRef<TextInput>();
  const leftRef = useAnimatedRef<TextInput>();
  const rightRef = useAnimatedRef<TextInput>();
  // Reanimated's web setNativeProps can't set an input's text, so web writes the DOM value.
  const setWebText = (i: number, text: string) => {
    const el = [leftRef, rightRef, bubbleRef][i].current as unknown as { value?: string } | null;
    if (el) el.value = text;
  };
  useAnimatedReaction(
    () => {
      const shown = drag.value >= 0 ? drag.value : pos.value;
      return [fmtW(shown), dur.value > 0 ? `-${fmtW(dur.value - shown)}` : 'LIVE', fmtW(Math.max(0, drag.value))];
    },
    (now, prev) => {
      const refs = [leftRef, rightRef, bubbleRef];
      for (let i = 0; i < 3; i++) {
        if (prev && now[i] === prev[i]) continue;
        if (i === 2 && drag.value < 0) continue;
        if (IS_WEB) scheduleOnRN(setWebText, i, now[i]);
        else setNativeProps(refs[i], { text: now[i] });
      }
    },
  );

  const label = (align: 'left' | 'right' | 'center', color: string, weight: 400 | 700, size: number) =>
    ({
      fontFamily: Platform.OS === 'web' ? `${FONT[weight]}, "Plus Jakarta Sans", system-ui, sans-serif` : FONT[weight],
      fontWeight: Platform.OS === 'web' ? (String(weight) as '400') : undefined,
      fontSize: size,
      lineHeight: Math.round(size * 1.35),
      fontVariant: ['tabular-nums'],
      color,
      textAlign: align,
      padding: 0,
      margin: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    }) as const;

  // cssInterop: false keeps NativeWind from lifting textAlign out of the style.
  const textInputProps = {
    editable: false,
    caretHidden: true,
    contextMenuHidden: true,
    pointerEvents: 'none',
    importantForAccessibility: 'no',
    accessibilityElementsHidden: true,
    ...({ cssInterop: false } as object),
  } as const;
  const remaining = duration > 0 ? `-${fmt(duration - position)}` : 'LIVE';

  return (
    <View className="mt-1" accessible accessibilityLabel="Position" accessibilityValue={{ text: `${fmt(position)}, ${remaining}` }}>
      <View
        className="justify-center py-3"
        onLayout={(e) => {
          width.value = Math.max(1, e.nativeEvent.layout.width);
        }}
        {...responder.panHandlers}
      >
        <View pointerEvents="none" className="h-2 overflow-hidden rounded-full bg-line">
          <Animated.View style={[{ height: 8, backgroundColor: colors.accent }, fill]} />
        </View>
        {duration > 0 ? (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', backgroundColor: colors.fg }, thumb]} />
        ) : null}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 80, bottom: 34, alignItems: 'center' }, bubble]}>
          <View className="rounded-full bg-fg px-2.5 py-1">
            <TextInput
              ref={bubbleRef}
              {...textInputProps}
              defaultValue={fmt(position)}
              style={[label('center', colors.bg, 700, 12), { width: 56 }]}
            />
          </View>
        </Animated.View>
      </View>
      <View className="flex-row justify-between" pointerEvents="none">
        <TextInput ref={leftRef} {...textInputProps} defaultValue={fmt(position)} style={[label('left', colors.muted, 400, 12), { width: 90 }]} />
        <TextInput ref={rightRef} {...textInputProps} defaultValue={remaining} style={[label('right', colors.muted, 400, 12), { width: 90 }]} />
      </View>
    </View>
  );
}
