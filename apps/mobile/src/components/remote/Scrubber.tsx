// Timeline: 8-high pill track, accent fill, a 16 thumb in the text color that
// grows to 22 while dragging with the time in a bubble above. One seek goes
// out on release.
import { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';

import { fmt } from '../../lib/format';
import { Text } from '../ui';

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
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const live = useRef({ width, duration, enabled, onSeek, drag: null as number | null, startX: 0 });
  Object.assign(live.current, { width, duration, enabled, onSeek });

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.enabled && live.current.duration > 0,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const l = live.current;
        l.startX = e.nativeEvent.locationX;
        l.drag = (Math.min(l.width, Math.max(0, l.startX)) / l.width) * l.duration;
        setDrag(l.drag);
      },
      onPanResponderMove: (_e, g) => {
        const l = live.current;
        const x = Math.min(l.width, Math.max(0, l.startX + g.dx));
        l.drag = (x / l.width) * l.duration;
        setDrag(l.drag);
      },
      onPanResponderRelease: () => {
        const l = live.current;
        if (l.drag != null) l.onSeek(Math.round(l.drag));
        l.drag = null;
        setDrag(null);
      },
      onPanResponderTerminate: () => {
        live.current.drag = null;
        setDrag(null);
      },
    }),
  ).current;

  const shown = drag ?? position;
  const frac = duration > 0 ? Math.min(1, Math.max(0, shown / duration)) : 0;
  const thumb = drag != null ? 22 : 16;
  const x = frac * width;

  return (
    <View className="mt-1">
      <View className="justify-center py-3" onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))} {...responder.panHandlers}>
        <View pointerEvents="none" className="h-2 overflow-hidden rounded-full bg-line">
          <View className="h-2 bg-accent" style={{ width: `${frac * 100}%` }} />
        </View>
        {duration > 0 ? (
          <View
            pointerEvents="none"
            className="absolute rounded-full bg-fg"
            style={{ width: thumb, height: thumb, left: x - thumb / 2, top: 12 + 4 - thumb / 2 }}
          />
        ) : null}
        {drag != null ? (
          <View pointerEvents="none" className="absolute items-center" style={{ left: x - 40, width: 80, bottom: 34 }}>
            <View className="rounded-full bg-fg px-2.5 py-1">
              <Text size={12} weight={700} tone="bg" tabular>
                {fmt(drag)}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
      <View className="flex-row justify-between">
        <Text size={12} tone="muted" tabular>
          {fmt(shown)}
        </Text>
        <Text size={12} tone="muted" tabular>
          {duration > 0 ? `-${fmt(duration - shown)}` : 'LIVE'}
        </Text>
      </View>
    </View>
  );
}
