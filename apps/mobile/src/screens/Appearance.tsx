// Mode, theme (5-column grid of split circles), icon set, and the
// home-screen icon that follows the theme.
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Path } from 'react-native-svg';

import { GroupLabel, ListGroup, ListRow, Screen, ScreenHeader, Segment, Text, Toggle, useToast } from '../components/ui';
import { useSettings } from '../lib/settings';
import { useTheme, type IconSet, type ModePref } from '../lib/theme';
import { colorsFor, THEME_NAMES, themeSlug, type ThemeName } from '../lib/themes';

const MODES: { value: ModePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];
const ICON_SETS: { value: IconSet; label: string }[] = [
  { value: 'material', label: 'Material Rounded' },
  { value: 'lucide', label: 'Lucide' },
];

const SWATCH = 48;

/** A circle split on the diagonal: the theme's bg and accent in the current mode, ringed when selected. */
function Swatch({ name, selected, onPress }: { name: ThemeName; selected: boolean; onPress: () => void }) {
  const { scheme, colors } = useTheme();
  const t = colorsFor(name, scheme);
  const r = SWATCH / 2;
  const id = `clip-${themeSlug(name)}`;
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={name} onPress={onPress} className="items-center">
      <View
        className="items-center justify-center rounded-full"
        style={{ width: SWATCH + 8, height: SWATCH + 8, borderWidth: 2, borderColor: selected ? colors.fg : 'transparent' }}
      >
        <View className="rounded-full" style={{ padding: 0, borderWidth: 2, borderColor: selected ? colors.bg : 'transparent' }}>
          <Svg width={SWATCH - 4} height={SWATCH - 4} viewBox={`0 0 ${SWATCH} ${SWATCH}`}>
            <Defs>
              <ClipPath id={id}>
                <Circle cx={r} cy={r} r={r} />
              </ClipPath>
            </Defs>
            <Circle cx={r} cy={r} r={r} fill={t.bg} />
            <Path d={`M${SWATCH} 0 L${SWATCH} ${SWATCH} L0 ${SWATCH} Z`} fill={t.accent} clipPath={`url(#${id})`} />
            <Circle cx={r} cy={r} r={r - 0.5} fill="none" stroke={colors.line} strokeWidth={1} />
          </Svg>
        </View>
      </View>
      <Text size={11} weight={selected ? 700 : 500} tone={selected ? 'fg' : 'muted'} numberOfLines={2} className="mt-1 text-center">
        {name}
      </Text>
    </Pressable>
  );
}

export function Appearance({ toastOnOpen = false }: { toastOnOpen?: boolean }) {
  const { theme, mode, icons, setTheme, setMode, setIcons } = useTheme();
  const { homeIcon, set } = useSettings();
  const toast = useToast();

  // The icon itself changes in useAppIconSync (root layout); demos show its toast.
  useEffect(() => {
    if (toastOnOpen) toast('Home screen icon updated', 60_000);
  }, [toastOnOpen, toast]);

  const rows: ThemeName[][] = [];
  for (let i = 0; i < THEME_NAMES.length; i += 5) rows.push(THEME_NAMES.slice(i, i + 5));

  return (
    <Screen scroll>
      <ScreenHeader title="Appearance" />
      <View className="gap-6">
        <View>
          <GroupLabel>Mode</GroupLabel>
          <Segment options={MODES} value={mode} onChange={setMode} />
        </View>
        <View>
          <GroupLabel>Theme</GroupLabel>
          <View className="gap-3 rounded-[24px] bg-card px-2 py-4">
            {rows.map((row, i) => (
              <View key={i} className="flex-row">
                {row.map((name) => (
                  <View key={name} className="flex-1">
                    <Swatch name={name} selected={name === theme} onPress={() => setTheme(name)} />
                  </View>
                ))}
              </View>
            ))}
          </View>
        </View>
        <View>
          <GroupLabel>Icons</GroupLabel>
          <Segment options={ICON_SETS} value={icons} onChange={setIcons} />
        </View>
        <ListGroup>
          <ListRow
            icon="palette"
            label="Home screen icon follows theme"
            right={<Toggle label="Home screen icon follows theme" value={homeIcon} onChange={(v) => set({ homeIcon: v })} />}
          />
        </ListGroup>
      </View>
    </Screen>
  );
}
