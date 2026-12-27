// First launch, no computers saved. A TV can be set up from here too.
import { router } from 'expo-router';
import { Linking, Platform, Pressable, View } from 'react-native';

import { Icon, type IconName } from '../components/Icon';
import { Logo } from '../components/Logo';
import { Button, Circle, Screen, Text } from '../components/ui';
import { useTheme } from '../lib/theme';

export const RELEASES_URL = 'https://github.com/debojitsaha/bedside/releases';

/** On web a real link that opens a new tab, so it still works when the demo sits in an iframe. */
const WEB_LINK = Platform.OS === 'web' ? ({ href: RELEASES_URL, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object) : null;

const ROWS: [IconName, string, string][] = [
  ['playc', 'Netflix, YouTube, Prime and more', 'Play, skip intros, subtitles, fullscreen'],
  ['swipe', 'No need to look', 'A big touch area with haptics'],
  ['lock', 'Private to your Wi-Fi', 'Encrypted, no account, no cloud'],
];

export function Welcome({ onTv }: { onTv: () => void }) {
  const { colors } = useTheme();
  return (
    <Screen>
      <View className="mt-14 items-center">
        <Logo size={84} />
        <Text size={28} weight={800} className="mt-5">
          Bedside
        </Text>
        <Text tone="muted" className="mt-1">
          Your computer's remote, from bed
        </Text>
      </View>
      <View className="mt-10 gap-4">
        {ROWS.map(([icon, title, body]) => (
          <View key={icon} className="flex-row items-center gap-3.5">
            <Circle size={44} className="bg-card">
              <Icon name={icon} size={22} color={colors.accent} />
            </Circle>
            <View className="flex-1">
              <Text weight={600}>{title}</Text>
              <Text size={13} tone="muted">
                {body}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View className="flex-1" />
      <Button label="Pair your computer" onPress={() => router.push('/pair')} />
      <Button label="Control a TV" icon="tv" variant="secondary" className="mt-2.5" onPress={onTv} />
      {WEB_LINK ? (
        <View className="mt-3 items-center py-1">
          <Text size={12} tone="muted" accessibilityRole="link" {...WEB_LINK}>
            Get the desktop app first
          </Text>
        </View>
      ) : (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(RELEASES_URL)} className="mt-3 items-center py-1">
          <Text size={12} tone="muted">
            Get the desktop app first
          </Text>
        </Pressable>
      )}
    </Screen>
  );
}
