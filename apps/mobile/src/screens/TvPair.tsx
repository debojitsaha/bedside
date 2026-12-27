// Pair a TV: the address (filled in when the TV was found on the Wi-Fi), then
// the code the TV shows. The code's first two characters are checked on the
// phone, so a typo clears the boxes without asking the TV.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';

import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/motion';
import { Button, Circle, GroupLabel, Screen, ScreenHeader, Text } from '../components/ui';
import { FONT } from '../components/ui/Text';
import { useHaptics, useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';
import { cancelPairing, startPairing, submitCode, useTv } from '../lib/tv';
import { PinBox } from './TypeIt';

export function TvPair({ host = '', name = '', bt }: { host?: string; name?: string; bt?: string }) {
  const { colors } = useTheme();
  const { thud } = useHaptics();
  const { haptics } = useSettings();
  const { pairing } = useTv();
  const [addr, setAddr] = useState(host);
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const codeRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (host) startPairing(host, name, bt);
    return cancelPairing;
  }, [host, name, bt]);

  const paired = pairing?.step === 'paired' ? pairing.tv : undefined;
  useEffect(() => {
    if (!paired) return;
    thud();
    router.replace({ pathname: '/tv', params: { fp: paired.fp } });
  }, [paired, thud]);

  const enter = (t: string) => {
    const next = t.replace(/[^0-9a-f]/gi, '').toUpperCase().slice(0, 6);
    setWrong(false);
    setCode(next);
    if (next.length < 6 || submitCode(next)) return;
    setWrong(true);
    setCode('');
    if (haptics && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  };

  const again = () => {
    setCode('');
    setWrong(false);
    startPairing(pairing?.host ?? addr, pairing?.name ?? name, bt);
  };

  const title = pairing?.name || name || 'your TV';
  let body;
  if (!pairing) {
    body = (
      <>
        <Text tone="muted" className="mb-6">
          Android TV, Google TV and boxes like the Airtel Xstream Box. Its address is in the TV's network settings.
        </Text>
        <GroupLabel>Address</GroupLabel>
        <TextInput
          value={addr}
          onChangeText={setAddr}
          autoFocus
          placeholder="192.168.1.30"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'url'}
          returnKeyType="go"
          onSubmitEditing={() => addr.trim() && startPairing(addr)}
          className="w-full rounded-[20px] bg-card px-4 py-4 text-fg"
          style={{ fontFamily: FONT[500], fontSize: 16 }}
          accessibilityLabel="Address"
        />
        <View className="flex-1" />
        <Button label="Connect" disabled={!addr.trim()} onPress={() => startPairing(addr)} />
      </>
    );
  } else if (pairing.error) {
    body = (
      <>
        <View className="flex-1 items-center justify-center">
          <Circle size={88} className="mb-6" style={{ backgroundColor: `${colors.bad}24` }}>
            <Icon name="tv" size={40} color={colors.bad} />
          </Circle>
          <Text tone="bad" className="px-2 text-center">
            {pairing.error}
          </Text>
        </View>
        <View className="gap-2.5">
          <Button label="Start again" icon="refresh" onPress={again} />
          <Button label="Go back" variant="secondary" onPress={() => router.back()} />
        </View>
      </>
    );
  } else if (pairing.step === 'code') {
    body = (
      <>
        <Text tone="muted" className="mb-6">
          Type the code {title} shows on screen.
        </Text>
        <GroupLabel>Code</GroupLabel>
        <Pressable onPress={() => codeRef.current?.focus()} accessibilityLabel="Code" className="w-full flex-row gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <PinBox key={i} digit={code[i]} focused={i === Math.min(code.length, 5)} wrong={wrong} />
          ))}
        </Pressable>
        {wrong ? (
          <Text tone="bad" className="mt-3 px-2">
            That's not the code on the TV. Check it and type it again.
          </Text>
        ) : null}
        <TextInput
          ref={codeRef}
          autoFocus
          value={code}
          onChangeText={enter}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          caretHidden
          style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
        />
      </>
    );
  } else {
    body = (
      <View className="flex-1 items-center justify-center">
        <ProgressRing indeterminate size={64} stroke={4}>
          <Icon name="tv" size={28} color={colors.accent} />
        </ProgressRing>
        <Text weight={600} className="mt-4 px-6 text-center" accessibilityLiveRegion="polite">
          {pairing.step === 'checking' ? 'Checking the code…' : `Connecting to ${title}…`}
        </Text>
        <Text size={13} tone="muted" className="mt-1 px-6 text-center">
          {pairing.step === 'checking' ? 'Almost there.' : 'A code will show on the TV.'}
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior="padding">
      <Screen>
        <ScreenHeader title="Add a TV" />
        {body}
      </Screen>
    </KeyboardAvoidingView>
  );
}
