// b10 · play/pause · f10, with prev / next outside them when the site has
// them (not on Netflix-like players, where Next episode does that job).
import { View } from 'react-native';

import { hasCap, type SessionState } from '@bedside/protocol';
import { isEpisodic } from '../../lib/format';
import { useRemote } from '../../lib/remote';
import { useHaptics } from '../../lib/settings';
import { IconButton } from '../ui';

export function Transport({ session }: { session: SessionState }) {
  const remote = useRemote(session);
  const { tick, thud } = useHaptics();
  const seek = hasCap(session, 'seek');
  const tracks = !isEpisodic(session.site);
  const seconds = remote.jumpMs / 1000;
  return (
    <View className="my-3 flex-row items-center justify-center gap-[18px]">
      {tracks && hasCap(session, 'prev') ? (
        <IconButton icon="prev" label="Previous" size={50} onPress={() => (tick(), remote.media('prev'))} />
      ) : null}
      <IconButton icon="b10" label={`Back ${seconds} seconds`} size={50} repeat disabled={!seek} onPress={() => (tick(), remote.seekBy(-1))} />
      <IconButton
        icon={session.playing ? 'pause' : 'play'}
        label={session.playing ? 'Pause' : 'Play'}
        size={68}
        variant="accent"
        disabled={!hasCap(session, 'play_pause')}
        onPress={() => (thud(), remote.media('play_pause'))}
      />
      <IconButton icon="f10" label={`Forward ${seconds} seconds`} size={50} repeat disabled={!seek} onPress={() => (tick(), remote.seekBy(1))} />
      {tracks && hasCap(session, 'next') ? (
        <IconButton icon="next" label="Next" size={50} onPress={() => (tick(), remote.media('next'))} />
      ) : null}
    </View>
  );
}
