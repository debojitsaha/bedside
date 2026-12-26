// Pair by typing the address and PIN from the Bedside menu. The next screen
// checks the certificate's match code before the PIN is sent.
import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';

import { Button, cn, GroupLabel, Screen, ScreenHeader, Text } from '../components/ui';
import { FONT } from '../components/ui/Text';
import { useConnection } from '../lib/connection';
import { useTheme } from '../lib/theme';

export function TypeIt({ initialAddr = '', initialPin = '', autoFocus = true }: { initialAddr?: string; initialPin?: string; autoFocus?: boolean }) {
  const { colors } = useTheme();
  const { pairManual } = useConnection();
  const [addr, setAddr] = useState(initialAddr);
  const [pin, setPin] = useState(initialPin);
  const [pinFocused, setPinFocused] = useState(!autoFocus && initialPin.length > 0);
  const pinRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ready = addr.trim().length > 0 && pin.length === 6;

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <ScreenHeader title="Type it instead" />
        <Text tone="muted" className="mb-6">
          Both are in the Bedside menu on your computer
        </Text>
        <GroupLabel>Address</GroupLabel>
        <TextInput
          value={addr}
          onChangeText={setAddr}
          autoFocus={autoFocus}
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
        <Pressable onPress={() => pinRef.current?.focus()} accessibilityLabel="PIN" className="w-full flex-row gap-2">
          {Array.from({ length: 6 }, (_, i) => {
            const focused = pinFocused && i === Math.min(pin.length, 5);
            return (
              <View
                key={i}
                className={cn('h-[52px] flex-1 items-center justify-center rounded-[18px] bg-card', focused && 'border-2 border-accent')}
              >
                <Text size={20} weight={700} tabular>
                  {pin[i] ?? ''}
                </Text>
              </View>
            );
          })}
        </Pressable>
        <TextInput
          ref={pinRef}
          value={pin}
          onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 6))}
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
            pairManual(addr, pin);
            router.push('/match');
          }}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}
