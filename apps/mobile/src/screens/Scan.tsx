// Scan the pairing QR code. Black, camera behind, accent frame, computers
// found on the Wi-Fi, and a "Type it instead" pill at the bottom. The QR
// carries the fingerprint, so no code check.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { parsePairingLink } from '@bedside/protocol';
import type { DiscoveredService } from '../../modules/bedside-native';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/motion/PressableScale';
import { IconButton, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { goHome } from '../lib/nav';
import { useHaptics } from '../lib/settings';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** "192.168.1.24:47900"; IPv6 hosts in brackets. */
const addrOf = (s: DiscoveredService) => (s.host.includes(':') ? `[${s.host}]:${s.port}` : `${s.host}:${s.port}`);

function Nearby() {
  const { discovered, startDiscovery, computers, connectTo } = useConnection();
  const { tick } = useHaptics();
  useEffect(() => startDiscovery(), [startDiscovery]);
  // One row per computer, newest name wins; at most three so the frame keeps its room.
  const list = discovered
    .filter((s, i, all) => !s.fp || all.findIndex((x) => x.fp === s.fp) === i)
    .slice(0, 3);
  if (!list.length) return null;

  const choose = (s: DiscoveredService) => {
    tick();
    const fp = s.fp?.toLowerCase();
    const saved = fp ? computers.find((c) => c.fp === fp) : undefined;
    if (saved) {
      connectTo(saved.fp);
      goHome();
      return;
    }
    router.push({ pathname: '/type', params: { addr: addrOf(s), name: s.displayName ?? s.name, ...(fp ? { fp } : {}) } });
  };

  return (
    <View className="mb-4 w-full">
      <Text size={11} weight={700} tone="white" caps className="mb-2 ml-4" style={{ opacity: 0.6 }}>
        Nearby computers
      </Text>
      <View className="overflow-hidden rounded-[24px]" style={{ backgroundColor: 'rgba(255,255,255,0.10)' }}>
        {list.map((s, i) => {
          const name = s.displayName ?? s.name;
          const paired = !!s.fp && computers.some((c) => c.fp === s.fp?.toLowerCase());
          return (
            <Fragment key={s.name}>
              {i > 0 ? <View className="ml-4 h-px" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} /> : null}
              <PressableScale
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityLabel={paired ? `Connect to ${name}` : `Pair with ${name}`}
                onPress={() => choose(s)}
                className="w-full flex-row items-center gap-3 px-4 py-[13px]"
              >
                <Icon name={s.os === 'windows' ? 'monitor' : 'laptop'} size={22} color="#FFFFFF" />
                <View className="flex-1">
                  <Text weight={600} tone="white" numberOfLines={1}>
                    {name}
                  </Text>
                  <Text size={12} tone="white" numberOfLines={1} style={{ opacity: 0.6 }}>
                    {paired ? 'Paired · tap to connect' : s.host}
                  </Text>
                </View>
                <Icon name="right" size={20} color="rgba(255,255,255,0.6)" />
              </PressableScale>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

export function Scan({ camera = Platform.OS !== 'web' }: { camera?: boolean }) {
  const insets = useSafeAreaInsets();
  const { pair } = useConnection();
  const { thud } = useHaptics();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [bad, setBad] = useState(false);
  const done = useRef(false);

  const onCode = (data: string) => {
    if (done.current) return;
    const link = parsePairingLink(data);
    if (!link) return setBad(true);
    done.current = true;
    thud();
    pair({ addr: link.addr, name: link.name, fp: link.fp, pin: link.pin });
    goHome();
  };

  const granted = camera && permission?.granted;
  return (
    <View className="flex-1 bg-black">
      {granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => onCode(data)}
        />
      ) : null}
      <View className="flex-1 px-[18px]" style={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 18 }}>
        <View className="flex-row items-center justify-between">
          <IconButton icon="close" label="Close" variant="glass" onPress={close} />
          <Text size={18} weight={700} tone="white">
            Scan pairing code
          </Text>
          <IconButton
            icon="flash"
            label={torch ? 'Turn off the flashlight' : 'Turn on the flashlight'}
            variant={torch ? 'accent' : 'glass'}
            disabled={!granted}
            onPress={() => setTorch((t) => !t)}
          />
        </View>
        <View className="flex-1 items-center justify-center">
          <View className="h-[210px] w-[210px] items-center justify-center rounded-[36px] border-4 border-accent">
            {camera && permission && !permission.granted ? (
              <Pressable onPress={requestPermission} className="rounded-full bg-accent px-4 py-2.5 active:opacity-70">
                <Text weight={700} tone="on-accent">
                  Allow camera
                </Text>
              </Pressable>
            ) : !granted ? (
              <Icon name="qr" size={64} color="rgba(255,255,255,0.35)" />
            ) : null}
          </View>
          <Text tone="white" className="mt-6 px-6 text-center" style={{ opacity: 0.8 }}>
            {bad
              ? "That's not a Bedside pairing code. Use the one from Show Pairing Code."
              : 'On your computer, open the Bedside menu and choose Show Pairing Code.'}
          </Text>
        </View>
        <Nearby />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/type')}
          className="flex-row items-center justify-center gap-2 self-center rounded-full bg-white/[0.14] px-5 py-3 active:opacity-70"
        >
          <Icon name="kb" size={20} color="#FFFFFF" />
          <Text weight={600} tone="white" numberOfLines={1}>
            Type it instead
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
