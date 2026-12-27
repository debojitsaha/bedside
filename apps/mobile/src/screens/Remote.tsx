// The remote: what's playing (swipe the artwork when several things are),
// scrubber, transport, action pills, the extras row (speed, audio, up next,
// search, trackpad), the touch area and volume.
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { hasCap, positionNow, type SessionState } from '@bedside/protocol';
import { Actions } from '../components/remote/Actions';
import { Artwork } from '../components/remote/Artwork';
import { Extras, type ExtraSheet } from '../components/remote/Extras';
import { RemoteHeader } from '../components/remote/Header';
import { Scrubber } from '../components/remote/Scrubber';
import { TouchArea } from '../components/remote/TouchArea';
import { Transport } from '../components/remote/Transport';
import { VolumeBar } from '../components/remote/VolumeBar';
import { AudioSheet } from '../components/sheets/AudioSheet';
import { SearchSheet } from '../components/sheets/SearchSheet';
import { SpeedSheet } from '../components/sheets/SpeedSheet';
import { UpNextSheet } from '../components/sheets/UpNextSheet';
import { Screen, Text } from '../components/ui';
import { useConnection } from '../lib/connection';
import { demo } from '../lib/demo';
import { useRemote } from '../lib/remote';
import { useVolumeControl } from '../lib/volume';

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

/** Web screenshot demos that open one of the extras sheets. */
const DEMO_SHEETS: string[] = ['speed', 'audio', 'upnext'];

export function Remote({ onPill }: { onPill: () => void }) {
  const { computer, sessions } = useConnection();
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ExtraSheet | null>(() => (demo && DEMO_SHEETS.includes(demo.screen) ? (demo.screen as ExtraSheet) : null));
  const close = () => setSheet(null);
  const index = Math.max(0, sessions.findIndex((s) => s.id === selected));
  const session = sessions[index];
  const remote = useRemote(session);
  const volume = useVolumeControl();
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
      <Extras session={session} onOpen={setSheet} />
      <TouchArea
        hint={`Tap · swipe ← → ${remote.jumpMs / 1000} s · ↑ ↓ volume`}
        onTap={remote.toggle}
        onSeek={remote.seekBy}
        onVolume={volume.step}
      />
      <VolumeBar control={volume} />
      <SpeedSheet session={session} visible={sheet === 'speed'} onClose={close} />
      <AudioSheet session={session} visible={sheet === 'audio'} onClose={close} />
      <UpNextSheet session={session} visible={sheet === 'upnext'} onClose={close} />
      <SearchSheet visible={sheet === 'search'} onClose={close} />
    </Screen>
  );
}
