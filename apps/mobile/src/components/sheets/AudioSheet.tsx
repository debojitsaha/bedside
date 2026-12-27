// Audio language (cap `audio`): the site's tracks, a tick on the one playing.
// A pick moves the tick at once; the next state frame confirms it.
import type { SessionState } from '@bedside/protocol';
import { useRemote } from '../../lib/remote';
import { useHaptics } from '../../lib/settings';
import { useTheme } from '../../lib/theme';
import { Icon } from '../Icon';
import { ListGroup, ListRow, Sheet, Text } from '../ui';
import { SheetTitle } from './SheetTitle';

export function AudioSheet({ session, visible, onClose }: { session: SessionState; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const remote = useRemote(session);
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
                if (!t.active) remote.media('set_audio', { value: t.id });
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
