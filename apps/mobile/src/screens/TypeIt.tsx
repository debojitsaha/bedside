// Pair by typing the address and PIN from the Bedside menu. The next screen
// checks the certificate's match code before the PIN is sent, unless the
// computer was found on the Wi-Fi and its certificate is the one it advertised.
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Button, cn, GroupLabel, Screen, ScreenHeader, Text } from '../components/ui';
import { FONT } from '../components/ui/Text';
import { useConnection } from '../lib/connection';
import { useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';

/** One PIN box: pops (1.08 → 1) when its digit arrives; red after a wrong PIN. */
function PinBox({ digit, focused, wrong }: { digit?: string; focused: boolean; wrong: boolean }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const had = useRef(!!digit);
  useEffect(() => {
    if (digit && !had.current && !reduced) {
      scale.value = withSequence(withTiming(1.08, { duration: 70 }), withSpring(1, { damping: 12, stiffness: 320 }));
    }
    had.current = !!digit;
  }, [digit, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[{ flex: 1 }, style]}>
      <View
        className={cn(
          'h-[52px] items-center justify-center rounded-[18px] bg-card',
          wrong ? 'border-2 border-bad' : focused && 'border-2 border-accent',
        )}
      >
        <Text size={20} weight={700} tabular>
          {digit ?? ''}
        </Text>
      </View>
    </Animated.View>
  );
}

interface Props {
  initialAddr?: string;
  initialPin?: string;
  autoFocus?: boolean;
  /** From discovery: the fingerprint and name the computer advertised. */
  expectedFp?: string;
  name?: string;
}

export function TypeIt({ initialAddr = '', initialPin = '', autoFocus = true, expectedFp, name }: Props) {
  const { colors } = useTheme();
  const { pairManual } = useConnection();
  const [addr, setAddr] = useState(initialAddr);
  const [pin, setPin] = useState(initialPin);
  const [pinFocused, setPinFocused] = useState(!autoFocus && initialPin.length > 0);
  const pinRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ready = addr.trim().length > 0 && pin.length === 6;

  // A wrong PIN is reported on the next screen; when the user comes back
  // here, the boxes shake, flash red and clear for another go.
  const { pending } = useConnection();
  const { haptics } = useSettings();
  const reduced = useReducedMotion();
  const [wrong, setWrong] = useState(false);
  const rejected = useRef(false);
  const shake = useSharedValue(0);
  useEffect(() => {
    if (pending?.error && /pin/i.test(pending.error)) rejected.current = true;
  }, [pending?.error]);
  useFocusEffect(
    useCallback(() => {
      if (!rejected.current) return;
      rejected.current = false;
      setWrong(true);
      setPin('');
      if (haptics && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      if (!reduced) {
        shake.value = withSequence(
          ...[-10, 10, -8, 8, -4, 4, 0].map((x) => withTiming(x, { duration: 45 })),
        );
      }
      const t = setTimeout(() => setWrong(false), 1200);
      pinRef.current?.focus();
      return () => clearTimeout(t);
    }, [haptics, reduced, shake]),
  );
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  return (
    // The screen shrinks above the keyboard (both platforms: where the system
    // already resized the window, the overlap is 0 and nothing moves twice) and
    // scrolls on short phones, so the fields and Connect stay reachable.
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior="padding">
      <Screen scroll className="flex-grow">
        <ScreenHeader title="Type it instead" />
        <Text tone="muted" className="mb-6">
          {name ? `Type the PIN from the Bedside menu on ${name}` : 'Both are in the Bedside menu on your computer'}
        </Text>
        <GroupLabel>Address</GroupLabel>
        <TextInput
          value={addr}
          onChangeText={setAddr}
          autoFocus={autoFocus && !initialAddr}
          placeholder="192.168.1.20"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'url'}
          returnKeyType="next"
          onSubmitEditing={() => pinRef.current?.focus()}
          className="mb-6 w-full rounded-[20px] bg-card px-4 py-4 text-fg"
          style={{ fontFamily: FONT[500], fontSize: 16 }}
          accessibilityLabel="Address"
        />
        <GroupLabel>PIN</GroupLabel>
        <Animated.View style={shakeStyle}>
          <Pressable onPress={() => pinRef.current?.focus()} accessibilityLabel="PIN" className="w-full flex-row gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <PinBox key={i} digit={pin[i]} focused={pinFocused && i === Math.min(pin.length, 5)} wrong={wrong} />
            ))}
          </Pressable>
        </Animated.View>
        <TextInput
          ref={pinRef}
          autoFocus={autoFocus && !!initialAddr}
          value={pin}
          onChangeText={(t) => {
            setWrong(false);
            setPin(t.replace(/\D/g, '').slice(0, 6));
          }}
          onFocus={() => setPinFocused(true)}
          onBlur={() => setPinFocused(false)}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          maxLength={6}
          caretHidden
          style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
        />
        <View className="flex-1" />
        <Button
          label="Connect"
          disabled={!ready}
          onPress={() => {
            pairManual(addr, pin, expectedFp, name);
            router.push('/match');
          }}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}
