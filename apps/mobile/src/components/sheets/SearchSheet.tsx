// Search a streaming site on the computer (feature `open`): pick the site,
// type, and the computer opens its search page (or home page when empty).
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { useConnection } from '../../lib/connectionContext';
import { activeSession } from '../../lib/effects';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Button, Sheet } from '../ui';
import { FONT } from '../ui/Text';
import { Choice } from './Choice';
import { SheetTitle } from './SheetTitle';

export const SEARCH_SITES = [
  { id: 'netflix', label: 'Netflix' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'prime', label: 'Prime' },
  { id: 'hotstar', label: 'Hotstar' },
] as const;
type Site = (typeof SEARCH_SITES)[number]['id'];

export function SearchSheet({ visible, onClose, initialQuery = '' }: { visible: boolean; onClose: () => void; initialQuery?: string }) {
  const { colors } = useTheme();
  const { send, sessions } = useConnection();
  const { tick, thud } = useHaptics();
  const [site, setSite] = useState<Site>('netflix');
  const [query, setQuery] = useState(initialQuery);

  // Start on the site that's playing, if it's one of these.
  useEffect(() => {
    if (!visible) return;
    const playing = activeSession(sessions)?.site;
    const match = SEARCH_SITES.find((s) => s.id === playing);
    if (match) setSite(match.id);
    // Only when the sheet opens.
  }, [visible]);

  const go = () => {
    thud();
    const q = query.trim();
    send({ t: 'open', site, ...(q ? { query: q } : {}) });
    setQuery('');
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle icon="search" title="Search" />
      <View className="flex-row gap-2">
        {SEARCH_SITES.map((s) => (
          <Choice
            key={s.id}
            grow
            label={s.label}
            active={site === s.id}
            onPress={() => {
              tick();
              setSite(s.id);
            }}
          />
        ))}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Show, movie or video"
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        onSubmitEditing={go}
        autoCorrect={false}
        className="mb-5 mt-3 w-full rounded-[20px] bg-bg px-4 py-4 text-fg"
        style={{ fontFamily: FONT[500], fontSize: 16 }}
        accessibilityLabel="Search for"
      />
      <Button label="Search" icon="search" onPress={go} />
    </Sheet>
  );
}
