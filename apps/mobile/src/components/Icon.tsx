// One icon set for both phones: SF Symbols on iOS, Material Symbols on
// Android (expo-symbols draws both).
import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';

const ICONS = {
  settings: { ios: 'gearshape', android: 'settings' },
  video: { ios: 'play.rectangle', android: 'smart_display' },
  prev: { ios: 'backward.end.fill', android: 'skip_previous' },
  next: { ios: 'forward.end.fill', android: 'skip_next' },
  back10: { ios: 'gobackward.10', android: 'replay_10' },
  fwd10: { ios: 'goforward.10', android: 'forward_10' },
  play: { ios: 'play.fill', android: 'play_arrow' },
  pause: { ios: 'pause.fill', android: 'pause' },
  volDown: { ios: 'speaker.wave.1.fill', android: 'volume_down' },
  mute: { ios: 'speaker.slash.fill', android: 'volume_off' },
  volUp: { ios: 'speaker.wave.3.fill', android: 'volume_up' },
  bed: { ios: 'bed.double', android: 'bed' },
  computer: { ios: 'desktopcomputer', android: 'computer' },
  check: { ios: 'checkmark', android: 'check' },
} as const satisfies Record<string, { ios: SFSymbol; android: string }>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: ColorValue }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return <SymbolView name={ICONS[name] as any} size={size} tintColor={color} />;
}
