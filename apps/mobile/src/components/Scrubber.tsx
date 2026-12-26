// Timeline with a draggable thumb. The position updates locally while you
// drag; one seek goes out when you let go.
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { usePalette } from '../lib/theme';

export function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function Scrubber({
  position,
  duration,
  enabled,
  onSeek,
}: {
  position: number;
  duration: number;
  enabled: boolean;
  onSeek: (ms: number) => void;
}) {
  const p = usePalette();
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const startX = useRef(0);
  const shown = drag ?? position;
  const frac = duration > 0 ? Math.min(1, Math.max(0, shown / duration)) : 0;

  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => enabled && duration > 0,
    onPanResponderGrant: (e) => {
      startX.current = e.nativeEvent.locationX;
      setDrag((startX.current / width) * duration);
    },
    onPanResponderMove: (_e, g) => {
      const x = Math.min(width, Math.max(0, startX.current + g.dx));
      setDrag((x / width) * duration);
    },
    onPanResponderRelease: () => {
      if (drag != null) onSeek(Math.round(drag));
      setDrag(null);
    },
    onPanResponderTerminate: () => setDrag(null),
  });

  return (
    <View>
      <View
        style={styles.hit}
        onLayout={(e: LayoutChangeEvent) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
        {...responder.panHandlers}
      >
        <View style={[styles.track, { backgroundColor: p.separator }]}>
          <View style={[styles.fill, { width: `${frac * 100}%`, backgroundColor: enabled ? p.text : p.secondary }]} />
        </View>
      </View>
      <View style={styles.times}>
        <Text style={[styles.time, { color: p.secondary }]}>{fmt(shown)}</Text>
        <Text style={[styles.time, { color: p.secondary }]}>{duration > 0 ? `-${fmt(duration - shown)}` : 'LIVE'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { paddingVertical: 12 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
