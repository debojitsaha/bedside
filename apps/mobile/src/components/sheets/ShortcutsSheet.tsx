// Shortcuts and Siri: every bedside://do/… link, to paste into an "Open URL"
// action in the Shortcuts app. Naming the shortcut lets Siri run it.
import { ScrollView, View } from 'react-native';

import { DEEP_ACTION_LABELS, DEEP_ACTIONS, deepLink } from '../../lib/deepActions';
import { Card, Sheet, Text } from '../ui';
import { SheetTitle } from './SheetTitle';

export function ShortcutsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle icon="code" title="Shortcuts and Siri" />
      <Text tone="muted" className="mb-4">
        In the Shortcuts app, add Open URL with one of these links. Name the shortcut to run it with Siri.
      </Text>
      <Card inset className="overflow-hidden">
        <ScrollView style={{ maxHeight: 380 }} bounces={false}>
          {DEEP_ACTIONS.map((a, i) => (
            <View key={a}>
              {i > 0 ? <View className="ml-4 h-px bg-line" /> : null}
              <View className="px-4 py-[11px]">
                <Text weight={600}>{DEEP_ACTION_LABELS[a]}</Text>
                <Text size={13} tone="accent" selectable>
                  {deepLink(a)}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </Card>
    </Sheet>
  );
}
