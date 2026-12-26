// Audio language (cap `audio`): the site's tracks, a tick on the one playing.
import type { SessionState } from '@bedside/protocol';
import { useConnection } from '../../lib/connectionContext';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { ListGroup, ListRow, Sheet, Text } from '../ui';
import { SheetTitle } from './SheetTitle';

export function AudioSheet({ session, visible, onClose }: { session: SessionState; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { send } = useConnection();
  const { tick } = useHaptics();
  const tracks = session.audio_tracks ?? [];
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetTitle icon="lang" title="Audio" />
      {tracks.length ? (
        <ListGroup inset>
          {tracks.map((t) => (
            <ListRow
              key={t.id}
              label={t.label}
              right={t.active ? <Icon name="tick" size={22} color={colors.accent} /> : undefined}
              onPress={() => {
                tick();
                if (!t.active) send({ t: 'media', session: session.id, action: 'set_audio', value: t.id });
                onClose();
              }}
            />
          ))}
        </ListGroup>
      ) : (
        <Text tone="muted">This video has one audio track.</Text>
      )}
    </Sheet>
  );
}
