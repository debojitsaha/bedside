import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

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
  const { computer, forget } = useConnection();

  return (
    <View style={[styles.screen, { backgroundColor: p.bg }]}>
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

      <Text style={[styles.section, { color: p.secondary }]}>COMPUTER</Text>
      <View style={[styles.card, { backgroundColor: p.card }]}>
        <Text style={{ color: p.text, fontSize: 17 }}>{computer?.name ?? 'None paired'}</Text>
        {computer ? <Text style={{ color: p.secondary, fontSize: 13 }}>{computer.addr}</Text> : null}
      </View>
      {computer ? (
        <Pressable
          onPress={() =>
            Alert.alert('Forget this computer?', 'You can pair it again from its QR code.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Forget',
                style: 'destructive',
                onPress: async () => {
                  await forget();
                  router.replace('/');
                },
              },
            ])
          }
          style={[styles.card, { backgroundColor: p.card }]}
        >
          <Text style={{ color: p.danger, fontSize: 17 }}>Forget computer</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => router.push('/pair')} style={[styles.card, { backgroundColor: p.card }]}>
          <Text style={{ color: p.accent, fontSize: 17 }}>Pair a computer</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20, gap: 8 },
  section: { fontSize: 13, marginTop: 16, marginLeft: 4 },
  segment: { flexDirection: 'row', borderRadius: 9, padding: 2 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 7 },
  card: { borderRadius: 12, padding: 16, gap: 4 },
});
