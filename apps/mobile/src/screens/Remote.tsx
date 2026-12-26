// The remote: what's playing (swipe the artwork when several things are),
// scrubber, transport, action pills, the touch area and volume.
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { hasCap, positionNow, type SessionState } from '@bedside/protocol';
import { Actions } from '../components/remote/Actions';
import { Artwork } from '../components/remote/Artwork';
import { RemoteHeader } from '../components/remote/Header';
import { Scrubber } from '../components/remote/Scrubber';
import { TouchArea } from '../components/remote/TouchArea';
import { Transport } from '../components/remote/Transport';
import { VolumeBar } from '../components/remote/VolumeBar';
import { Screen, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { useRemote } from '../lib/remote';

/** Redraws twice a second so the position moves between state frames. */
function LiveScrubber({ session }: { session: SessionState }) {
  const remote = useRemote(session);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!session.playing) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [session.playing]);
  return (
    <Scrubber
      position={positionNow(session)}
      duration={session.dur_ms}
      enabled={hasCap(session, 'seek')}
      onSeek={(ms) => remote.media('seek_to', { pos_ms: ms })}
    />
  );
}

export function Remote({ onPill }: { onPill: () => void }) {
  const { computer, sessions, volume } = useConnection();
  const [selected, setSelected] = useState<string | null>(null);
  const index = Math.max(0, sessions.findIndex((s) => s.id === selected));
  const session = sessions[index];
  const remote = useRemote(session);
  if (!session) return null;

  return (
    <Screen>
      <RemoteHeader name={computer?.name ?? ''} dot="good" onPill={onPill} />
      <Artwork sessions={sessions} index={index} onIndex={(i) => setSelected(sessions[i].id)} />
      <View className="mt-3.5">
        <Text size={20} weight={700} numberOfLines={1}>
          {session.title}
        </Text>
        {session.subtitle ? (
          <Text size={13} tone="muted" numberOfLines={1}>
            {session.subtitle}
          </Text>
        ) : null}
      </View>
      <LiveScrubber session={session} />
      <Transport session={session} />
      <Actions session={session} />
      <TouchArea
        hint={`Tap · swipe ← → ${remote.jumpMs / 1000} s · ↑ ↓ volume`}
        onTap={remote.toggle}
        onSeek={remote.seekBy}
        onVolume={remote.volume}
      />
      <VolumeBar volume={volume} onStep={remote.volume} />
    </Screen>
  );
}
