// Up next (cap `up_next`): what the site plays next, with 56 × 32 artwork.
import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';

import type { SessionState, UpNextItem } from '@bedside/protocol';
import { useConnection } from '../../lib/connectionContext';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { PressableScale } from '../motion/PressableScale';
import { Card, Sheet, Text } from '../ui';
import { SheetTitle } from './SheetTitle';

function Row({ item, onPress }: { item: UpNextItem; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`Play ${item.title}`}
      onPress={onPress}
      className="w-full flex-row items-center gap-3 px-4 py-[11px]"
    >
      <View className="h-8 w-14 items-center justify-center overflow-hidden rounded-[10px] bg-card">
        {item.artwork ? (
          <Image source={{ uri: item.artwork }} style={{ width: 56, height: 32 }} contentFit="cover" transition={150} />
        ) : (
          <Icon name="film" size={18} color={colors.muted} />
        )}
      </View>
      <View className="flex-1">
        <Text weight={600} numberOfLines={1}>
          {item.title}
        </Text>
        {item.subtitle ? (
          <Text size={12} tone="muted" numberOfLines={1}>
            {item.subtitle}
          </Text>
        ) : null}
      </View>
      <Icon name="play" size={20} color={colors.accent} />
    </PressableScale>
  );
}

export function UpNextSheet({ session, visible, onClose }: { session: SessionState; visible: boolean; onClose: () => void }) {
  const { send } = useConnection();
  const { tick } = useHaptics();
  const items = session.up_next ?? [];
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle icon="list" title="Up next" />
      {items.length ? (
        <Card inset className="overflow-hidden">
          <ScrollView style={{ maxHeight: 360 }} bounces={false}>
            {items.map((item, i) => (
              <View key={item.id}>
                {i > 0 ? <View className="ml-4 h-px bg-line" /> : null}
                <Row
                  item={item}
                  onPress={() => {
                    tick();
                    send({ t: 'media', session: session.id, action: 'play_item', value: item.id });
                    onClose();
                  }}
                />
              </View>
            ))}
          </ScrollView>
        </Card>
      ) : (
        <Text tone="muted">Nothing queued on this page.</Text>
      )}
    </Sheet>
  );
}
