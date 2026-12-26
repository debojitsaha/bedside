// Pair by scanning the QR code the computer shows. Scanning it with the
// iPhone Camera app also lands here, through the bedside:// link.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { parsePairingLink } from '@bedside/protocol';
import { useConnection } from '../lib/connection';
import { usePalette } from '../lib/theme';

export default function Pair() {
  const p = usePalette();
  const { pair } = useConnection();
  const [permission, requestPermission] = useCameraPermissions();
  const params = useLocalSearchParams<{ addr?: string; name?: string; pin?: string; fp?: string }>();
  const done = useRef(false);

  const finish = (url: string) => {
    if (done.current) return;
    const link = parsePairingLink(url);
    if (!link) return;
    done.current = true;
    pair({ addr: link.addr, name: link.name, fp: link.fp, pin: link.pin });
    router.replace('/');
  };

  // Opened from the bedside://pair?... link.
  useEffect(() => {
    if (params.addr && params.pin && params.fp) {
      const q = new URLSearchParams({ addr: params.addr, pin: params.pin, fp: params.fp, name: params.name ?? '' });
      finish(`bedside://pair?${q.toString()}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.addr, params.pin, params.fp]);

  if (!permission) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  if (!permission.granted) {
    return (
      <View style={[styles.center, { backgroundColor: p.bg }]}>
        <Text style={[styles.text, { color: p.text }]}>bedside needs the camera to scan the pairing code.</Text>
        <Pressable onPress={requestPermission} style={[styles.button, { backgroundColor: p.accent }]}>
          <Text style={styles.buttonText}>Allow camera</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => finish(data)}
      />
      <Text style={[styles.hint, { color: p.secondary }]}>
        On your computer, open the bedside menu and choose Show Pairing QR Code.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
  text: { fontSize: 17, textAlign: 'center' },
  button: { paddingHorizontal: 24, paddingVertical: 14, borderRadius: 14 },
  buttonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  hint: { fontSize: 13, textAlign: 'center', padding: 20 },
});
