// Check the code: the computer shows the same 8 characters in its menu. If
// they match, the certificate is the computer's own and the PIN goes out.
// A computer found on the Wi-Fi already said which certificate it has: when
// the one seen matches, the PIN goes out without asking.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { matchCode } from '@bedside/protocol';
import { Icon } from '../components/Icon';
import { Button, Card, Circle, Screen, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { goHome } from '../lib/nav';
import { useHaptics } from '../lib/settings';
import { useTheme } from '../lib/theme';

export function Match() {
  const { colors } = useTheme();
  const { pending, pairManual, confirmPair, cancelPair } = useConnection();
  const { thud } = useHaptics();
  const [busy, setBusy] = useState(false);

  const leave = () => {
    cancelPair();
    if (router.canGoBack()) router.back();
  };

  const name = pending?.name ?? 'Your computer';
  const code = pending?.fp ? matchCode(pending.fp) : null;
  const error = pending?.error ?? null;
  const trusted = !!pending?.expectedFp && pending.fp === pending.expectedFp;
  /** Still waiting to see whether the certificate is the advertised one. */
  const checking = !!pending?.expectedFp && !pending.fp && !error;
  const autoTried = useRef(false);

  const connect = async () => {
    if (!pending) return;
    if (!pending.fp) return pairManual(pending.addr, pending.pin);
    setBusy(true);
    const ok = await confirmPair();
    setBusy(false);
    if (ok) {
      thud();
      goHome();
    }
  };

  useEffect(() => {
    if (!trusted || autoTried.current) return;
    autoTried.current = true;
    connect();
    // connect reads the latest pending itself.
  }, [trusted]);

  if ((trusted || checking) && !error) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center">
          <Circle size={88} className="mb-6" style={{ backgroundColor: `${colors.accent}38` }}>
            <Icon name="laptop" size={40} color={colors.accent} />
          </Circle>
          <Text size={28} weight={800} className="text-center">
            Connecting…
          </Text>
          <Text tone="muted" className="mt-2 px-2 text-center">
            {`Pairing with ${name}. This takes a second.`}
          </Text>
        </View>
        <Button label="Cancel" variant="secondary" onPress={leave} />
      </Screen>
    );
  }

  return (
    <Screen>
      <View className="flex-1 items-center justify-center">
        <Circle size={88} className="mb-6" style={{ backgroundColor: `${colors.accent}38` }}>
          <Icon name="laptop" size={40} color={colors.accent} />
        </Circle>
        <Text size={28} weight={800}>
          Check the code
        </Text>
        <Text tone="muted" className="mt-2 px-2 text-center">
          {name} should show the same code. If it does, you're talking to your own computer.
        </Text>
        <Card className="mt-7 w-full items-center rounded-[28px] py-6">
          {code ? (
            <Text size={36} weight={800} tabular style={{ letterSpacing: 2, lineHeight: 44 }}>
              {code}
            </Text>
          ) : (
            <Text size={16} weight={600} tone="muted" style={{ lineHeight: 44 }}>
              {error ? 'No code' : 'Connecting…'}
            </Text>
          )}
        </Card>
        {error ? (
          <Text tone="bad" className="mt-4 px-2 text-center">
            {error}
          </Text>
        ) : null}
      </View>
      <View className="gap-2.5">
        <Button
          label={busy ? 'Connecting…' : error && !code ? 'Try again' : 'It matches, connect'}
          disabled={busy || (!code && !error)}
          onPress={connect}
        />
        <Button label={error ? 'Go back' : "It doesn't match"} variant="secondary" onPress={leave} />
      </View>
    </Screen>
  );
}
