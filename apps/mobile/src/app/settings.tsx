import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '../components/Icon';
import { useConnection } from '../lib/connection';
import type { ThemePref } from '../lib/storage';
import { usePalette, useThemePref } from '../lib/theme';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function Settings() {
  const p = usePalette();
  const { pref, setPref } = useThemePref();
  const { status, computer, computers, connectTo, reconnect, disconnect, forget } = useConnection();

  const statusText =
    status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting…' : status === 'offline' ? 'Offline, retrying' : '';

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={styles.screen}>
      <Text style={[styles.section, { color: p.secondary }]}>COMPUTERS</Text>
      <View style={[styles.group, { backgroundColor: p.card }]}>
        {computers.length === 0 ? (
          <Text style={[styles.rowText, { color: p.secondary, padding: 16 }]}>None paired yet</Text>
        ) : null}
        {computers.map((c, i) => {
          const on = computer?.fp === c.fp;
          return (
            <Pressable
              key={c.fp}
              onPress={() => (on ? undefined : connectTo(c.fp))}
              onLongPress={() =>
                Alert.alert(`Forget ${c.name}?`, 'You can pair it again from its QR code.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Forget', style: 'destructive', onPress: () => forget(c.fp) },
                ])
              }
              style={({ pressed }) => [
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.separator },
                pressed && { opacity: 0.6 },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Icon name="computer" color={p.secondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowText, { color: p.text }]} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={{ color: p.secondary, fontSize: 13 }}>{on && statusText ? statusText : c.addr}</Text>
              </View>
              {on ? <Icon name="check" color={p.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: p.secondary }]}>Tap a computer to switch to it. Press and hold to forget it.</Text>

      <View style={[styles.group, { backgroundColor: p.card }]}>
        <Row p={p} label="Add a computer" color={p.accent} onPress={() => router.push('/pair')} first />
        {computer ? <Row p={p} label="Reconnect" color={p.accent} onPress={reconnect} /> : null}
        {computer ? (
          <Row
            p={p}
            label={`Disconnect from ${computer.name}`}
            color={p.danger}
            onPress={async () => {
              await disconnect();
              router.back();
            }}
          />
        ) : null}
      </View>

      <Text style={[styles.section, { color: p.secondary }]}>APPEARANCE</Text>
      <View style={[styles.segment, { backgroundColor: p.card }]}>
        {THEMES.map((t) => {
          const on = pref === t.value;
          return (
            <Pressable
              key={t.value}
              onPress={() => setPref(t.value)}
              style={[styles.segItem, on && { backgroundColor: p.bg }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={{ color: p.text, fontWeight: on ? '600' : '400' }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function Row({ p, label, color, onPress, first }: { p: ReturnType<typeof usePalette>; label: string; color: string; onPress: () => void; first?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.separator },
        pressed && { opacity: 0.6 },
      ]}
      accessibilityRole="button"
    >
      <Text style={[styles.rowText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 8 },
  section: { fontSize: 13, marginTop: 16, marginLeft: 4 },
  hint: { fontSize: 13, marginLeft: 4, marginBottom: 8 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  rowText: { fontSize: 17 },
  segment: { flexDirection: 'row', borderRadius: 9, padding: 2 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 7 },
});
