// Trackpad: the big card moves the computer's pointer. One finger drags (with
// acceleration), a tap clicks, a two-finger tap right-clicks, two fingers
// scroll. Left / Right pills click, and the keyboard pill opens a field whose
// typing goes straight to the computer.
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, PanResponder, TextInput, View } from 'react-native';

import { Icon } from '../components/Icon';
import { Pill, Screen, ScreenHeader, Text } from '../components/ui';
import { FONT } from '../components/ui/Text';
import { useConnection } from '../lib/connectionContext';
import { useHaptics } from '../lib/settings';
import { useTheme } from '../lib/theme';

/** Movement under this (px) still counts as a tap. */
const TAP_SLOP = 8;
const TAP_MS = 280;

/** Pointer gain grows with finger speed (px/ms): slow drags are precise, flicks cross the screen. */
function gain(speed: number) {
  return Math.min(4, 1.1 + speed * 1.6);
}

function useTrackpadGestures(onTap: (fingers: number) => void) {
  const { send } = useConnection();
  const sendRef = useRef(send);
  sendRef.current = send;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;

  return useMemo(() => {
    let start = 0;
    let fingers = 1;
    let maxFingers = 1;
    let moved = false;
    let prev = { dx: 0, dy: 0, t: 0 };
    const acc = { mx: 0, my: 0, sx: 0, sy: 0 };
    let frame: ReturnType<typeof requestAnimationFrame> | null = null;

    const flush = () => {
      frame = null;
      if (acc.mx || acc.my) sendRef.current({ t: 'move', dx: acc.mx, dy: acc.my });
      if (acc.sx || acc.sy) sendRef.current({ t: 'scroll', dx: acc.sx, dy: acc.sy });
      acc.mx = acc.my = acc.sx = acc.sy = 0;
    };
    const schedule = () => {
      frame ??= requestAnimationFrame(flush);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        start = Date.now();
        fingers = Math.max(1, e.nativeEvent.touches.length);
        maxFingers = fingers;
        moved = false;
        prev = { dx: 0, dy: 0, t: start };
      },
      onPanResponderMove: (_e, g) => {
        const now = Date.now();
        const n = Math.max(1, g.numberActiveTouches);
        // The centre jumps when a finger lands or lifts: start measuring again from here.
        if (n !== fingers) {
          fingers = n;
          maxFingers = Math.max(maxFingers, n);
          prev = { dx: g.dx, dy: g.dy, t: now };
          return;
        }
        const ddx = g.dx - prev.dx;
        const ddy = g.dy - prev.dy;
        const dt = Math.max(1, now - prev.t);
        prev = { dx: g.dx, dy: g.dy, t: now };
        if (Math.abs(g.dx) + Math.abs(g.dy) > TAP_SLOP) moved = true;
        if (!moved) return;
        if (n >= 2) {
          // Natural scrolling: content follows the fingers.
          acc.sx -= ddx;
          acc.sy -= ddy;
        } else {
          const k = gain(Math.hypot(ddx, ddy) / dt);
          acc.mx += ddx * k;
          acc.my += ddy * k;
        }
        schedule();
      },
      onPanResponderRelease: () => {
        flush();
        if (!moved && Date.now() - start < TAP_MS) tapRef.current(maxFingers);
      },
      onPanResponderTerminate: () => flush(),
    });
  }, []);
}

/** Longest common prefix length, to turn a text field change into backspaces + new text. */
function common(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i;
}

export function Trackpad() {
  const { colors } = useTheme();
  const { send, computer } = useConnection();
  const { tick } = useHaptics();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  const click = (b: 'left' | 'right') => {
    tick();
    send({ t: 'click', b });
  };
  const pan = useTrackpadGestures((n) => click(n >= 2 ? 'right' : 'left'));

  useEffect(() => {
    if (typing) input.current?.focus();
  }, [typing]);

  const onChange = (next: string) => {
    const k = common(text, next);
    for (let i = 0; i < text.length - k; i += 1) send({ t: 'key', k: 'backspace' });
    const added = next.slice(k);
    if (added) send({ t: 'text', s: added });
    // Keep only a short tail so the field never grows without end.
    setText(next.length > 64 ? next.slice(-32) : next);
  };

  return (
    // The trackpad shrinks so the typing field sits right above the keyboard
    // (both platforms; no double lift where the system resized the window).
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior="padding">
      <Screen>
        <ScreenHeader title="Trackpad" />
        <View
          {...pan.panHandlers}
          accessibilityLabel="Trackpad surface"
          className="flex-1 items-center justify-center rounded-[32px] bg-card px-6"
        >
          <Icon name="mouse" size={36} color={colors.muted} />
          <Text tone="muted" className="mt-3 text-center">
            Drag to move · tap to click · two fingers to scroll
          </Text>
        </View>
        <View className="mt-3 flex-row gap-2.5">
          <View className="flex-1">
            <Pill className="w-full" label="Left" onPress={() => click('left')} />
          </View>
          <View className="flex-1">
            <Pill className="w-full" label="Right" onPress={() => click('right')} />
          </View>
        </View>
        {typing ? (
          <TextInput
            ref={input}
            value={text}
            onChangeText={onChange}
            onKeyPress={({ nativeEvent }) => {
              // An empty field reports no change for Backspace, so send it here.
              if (nativeEvent.key === 'Backspace' && text.length === 0) send({ t: 'key', k: 'backspace' });
            }}
            onSubmitEditing={() => {
              send({ t: 'key', k: 'enter' });
              setText('');
            }}
            onBlur={() => setTyping(false)}
            submitBehavior="submit"
            returnKeyType="send"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            placeholder={`Type on ${computer?.name ?? 'your computer'}`}
            placeholderTextColor={colors.muted}
            className="mt-2.5 w-full rounded-[20px] bg-card px-4 py-4 text-fg"
            style={{ fontFamily: FONT[500], fontSize: 16 }}
            accessibilityLabel="Type on the computer"
          />
        ) : (
          <View className="mt-2.5">
            <Pill className="w-full" icon="kb" label="Keyboard" onPress={() => (tick(), setTyping(true))} />
          </View>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
