// Settings: computers and appearance, the remote's controls (haptics, jump,
// dim, phone volume buttons, lock screen controls), Shortcuts and Siri, about.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, PermissionsAndroid, Platform, View } from 'react-native';

import { ComputersSheet } from '../components/ComputersSheet';
import { ShortcutsSheet } from '../components/sheets/ShortcutsSheet';
import { ListGroup, ListRow, Screen, ScreenHeader, Segment, Toggle } from '../components/ui';
import { useConnection } from '../lib/connection';
import { DIM_OPTIONS, JUMP_OPTIONS, useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';

export const SOURCE_URL = 'https://github.com/debojitsaha/bedside';

const JUMPS = JUMP_OPTIONS.map((v) => ({ value: v, label: `${v} s` }));
const DIMS = DIM_OPTIONS.map((v) => ({ value: v, label: v ? `${v} s` : 'Off' }));

/** Android 13+ shows the media notification (lock screen controls, volume buttons) only with this permission. */
async function allowNotifications() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  try {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  } catch {
    // Without it the controls still work from the app; the notification just doesn't show.
  }
}

export function Settings({ sheetOpen = false }: { sheetOpen?: boolean }) {
  const { computers } = useConnection();
  const { theme } = useTheme();
  const settings = useSettings();
  const [sheet, setSheet] = useState(sheetOpen);
  const [shortcuts, setShortcuts] = useState(false);
  const native = (patch: { lockControls?: boolean; volumeButtons?: boolean }) => {
    if (Object.values(patch).some(Boolean)) allowNotifications();
    settings.set(patch);
  };

  return (
    <>
      <Screen scroll>
        <ScreenHeader title="Settings" />
        <View className="gap-6">
          <ListGroup>
            <ListRow icon="laptop" label="Computers" value={String(computers.length)} chevron onPress={() => setSheet(true)} />
            <ListRow icon="palette" label="Appearance" value={theme} chevron onPress={() => router.push('/appearance')} />
          </ListGroup>
          <ListGroup label="Controls">
            <ListRow
              icon="vib"
              label="Haptics"
              right={<Toggle label="Haptics" value={settings.haptics} onChange={(haptics) => settings.set({ haptics })} />}
            />
            <ListRow icon="f10" label="Jump length">
              <Segment small inset options={JUMPS} value={settings.jump} onChange={(jump) => settings.set({ jump })} />
            </ListRow>
            <ListRow icon="moon" label="Dim screen after">
              <Segment small inset options={DIMS} value={settings.dim} onChange={(dim) => settings.set({ dim })} />
            </ListRow>
            <ListRow
              icon="vu"
              label="Phone volume buttons"
              detail="Change the computer's volume"
              right={
                <Toggle label="Phone volume buttons" value={settings.volumeButtons} onChange={(volumeButtons) => native({ volumeButtons })} />
              }
            />
            <ListRow
              icon="lock"
              label="Lock screen controls"
              detail="Play, pause and jump without unlocking"
              right={<Toggle label="Lock screen controls" value={settings.lockControls} onChange={(lockControls) => native({ lockControls })} />}
            />
          </ListGroup>
          <ListGroup>
            <ListRow icon="code" label="Shortcuts and Siri" detail="Links for the Shortcuts app" chevron onPress={() => setShortcuts(true)} />
          </ListGroup>
          <ListGroup label="About">
            <ListRow icon="info" label="Version" value={Constants.expoConfig?.version ?? ''} />
            <ListRow icon="code" label="Source code" chevron onPress={() => Linking.openURL(SOURCE_URL)} />
          </ListGroup>
        </View>
      </Screen>
      <ComputersSheet visible={sheet} onClose={() => setSheet(false)} />
      <ShortcutsSheet visible={shortcuts} onClose={() => setShortcuts(false)} />
    </>
  );
}
