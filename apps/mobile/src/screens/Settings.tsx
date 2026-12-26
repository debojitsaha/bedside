import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { ComputersSheet } from '../components/ComputersSheet';
import { ListGroup, ListRow, Screen, ScreenHeader, Segment, Toggle } from '../components/ui';
import { useConnection } from '../lib/connection';
import { DIM_OPTIONS, JUMP_OPTIONS, useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';

export const SOURCE_URL = 'https://github.com/debojitsaha/bedside';

const JUMPS = JUMP_OPTIONS.map((v) => ({ value: v, label: `${v} s` }));
const DIMS = DIM_OPTIONS.map((v) => ({ value: v, label: v ? `${v} s` : 'Off' }));

export function Settings({ sheetOpen = false }: { sheetOpen?: boolean }) {
  const { computers } = useConnection();
  const { theme } = useTheme();
  const settings = useSettings();
  const [sheet, setSheet] = useState(sheetOpen);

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
          </ListGroup>
          <ListGroup label="About">
            <ListRow icon="info" label="Version" value={Constants.expoConfig?.version ?? ''} />
            <ListRow icon="code" label="Source code" chevron onPress={() => Linking.openURL(SOURCE_URL)} />
          </ListGroup>
        </View>
      </Screen>
      <ComputersSheet visible={sheet} onClose={() => setSheet(false)} />
    </>
  );
}
