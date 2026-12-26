// A no-look surface for the dark: tap to play or pause, swipe left or right
// to jump 10 s, swipe up or down for volume. Every gesture gives a haptic tick.
import * as Haptics from 'expo-haptics';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '../lib/theme';

const SWIPE = 40;

export function GesturePad({
  onTap,
  onSeek,
  onVolume,
  onActive,
}: {
  onTap: () => void;
  onSeek: (deltaMs: number) => void;
  onVolume: (up: boolean) => void;
  /** Called while a finger is on the pad, so the screen can stop scrolling. */
  onActive?: (active: boolean) => void;
}) {
  const p = usePalette();
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    // Keep vertical swipes here: without this the screen's scroll view takes
    // them and volume swipes do nothing.
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => onActive?.(true),
    onPanResponderTerminate: () => onActive?.(false),
    onPanResponderRelease: (_e, g) => {
      onActive?.(false);
      const { dx, dy } = g;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onTap();
      } else if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > SWIPE) {
        Haptics.selectionAsync();
        onSeek(dx > 0 ? 10_000 : -10_000);
      } else if (Math.abs(dy) > SWIPE) {
        Haptics.selectionAsync();
        onVolume(dy < 0);
      }
    },
  });
  return (
    <View style={[styles.pad, { backgroundColor: p.card }]} {...responder.panHandlers}>
      <Text style={[styles.hint, { color: p.secondary }]}>Tap to play or pause</Text>
      <Text style={[styles.hint, { color: p.secondary }]}>Swipe ← → to jump 10 s · ↑ ↓ for volume</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, minHeight: 160, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 6 },
  hint: { fontSize: 13 },
});
