// The remote: what's playing, a scrubber, transport, streaming actions,
// and a gesture pad for the dark.
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Link, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { hasCap, positionNow, type MediaAction, type SessionState } from '@bedside/protocol';
import { GesturePad } from '../components/GesturePad';
import { Icon, type IconName } from '../components/Icon';
import { Scrubber } from '../components/Scrubber';
import { useConnection } from '../lib/connection';
import { usePalette, type Palette } from '../lib/theme';

export default function Remote() {
  const p = usePalette();
  const { status, computer, computers, sessions, error, send, reconnect } = useConnection();
  const [selected, setSelected] = useState<string | null>(null);
  const [, tick] = useState(0);
  const [padActive, setPadActive] = useState(false);

  // Redraw twice a second so the scrubber moves between state frames.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);

  const session: SessionState | undefined = sessions.find((s) => s.id === selected) ?? sessions[0];

  const media = (action: MediaAction, extra: { pos_ms?: number; delta_ms?: number } = {}) => {
    if (!session) return;
    send({ t: 'media', session: session.id, action, ...extra });
  };
  const key = (k: string) => send({ t: 'key', k });

  const header = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Link href="/settings" asChild>
            <Pressable hitSlop={12} accessibilityLabel="Settings">
              <Icon name="settings" color={p.accent} />
            </Pressable>
          </Link>
        ),
      }}
    />
  );

  if (status === 'unsupported') {
    return <Empty p={p} title="This phone isn't supported yet" body="bedside runs on iPhone and Android." />;
  }
  if (!computer && computers.length > 0) {
    return (
      <>
        {header}
        <Empty p={p} title="Not connected" body="Choose which computer to control.">
          <Link href="/settings" asChild>
            <Pressable style={[styles.primary, { backgroundColor: p.accent }]}>
              <Text style={styles.primaryText}>Choose a computer</Text>
            </Pressable>
          </Link>
        </Empty>
      </>
    );
  }
  if (!computer) {
    return (
      <>
        {header}
        <Empty p={p} title="No computer paired" body="Open bedside on your Mac or PC and choose Show Pairing QR Code.">
          <Link href="/pair" asChild>
            <Pressable style={[styles.primary, { backgroundColor: p.accent }]}>
              <Text style={styles.primaryText}>Scan QR code</Text>
            </Pressable>
          </Link>
        </Empty>
      </>
    );
  }

  const live = status === 'connected';
  return (
    <ScrollView contentContainerStyle={styles.screen} style={{ backgroundColor: p.bg }} scrollEnabled={!padActive}>
      {header}
      <View style={styles.statusRow}>
        <Link href="/settings" asChild>
          <Pressable style={styles.statusLink} accessibilityRole="button" accessibilityHint="Switch or disconnect computers">
            <View style={[styles.dot, { backgroundColor: live ? p.good : p.secondary }]} />
            <Text style={[styles.statusText, { color: p.secondary }]} numberOfLines={1}>
              {computer.name} · {live ? 'Connected' : status === 'connecting' ? 'Connecting…' : 'Offline'}
            </Text>
          </Pressable>
        </Link>
        {!live ? (
          <Pressable onPress={reconnect} hitSlop={8} accessibilityRole="button">
            <Text style={{ color: p.accent, fontSize: 13, fontWeight: '600' }}>Reconnect</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={[styles.error, { color: p.danger }]}>{error}</Text> : null}

      {sessions.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {sessions.map((s) => {
            const on = s.id === session?.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => setSelected(s.id)}
                style={[styles.chip, { backgroundColor: on ? p.text : p.card }]}
              >
                <Text style={{ color: on ? p.bg : p.text, fontSize: 13 }} numberOfLines={1}>
                  {s.playing ? '▶︎ ' : ''}
                  {s.app}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {session ? (
        <>
          <View style={styles.nowPlaying}>
            {session.artwork ? (
              <Image source={{ uri: session.artwork }} style={styles.art} contentFit="cover" transition={200} />
            ) : (
              <View style={[styles.art, { backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }]}>
                <Icon name="video" size={36} color={p.secondary} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: p.text }]} numberOfLines={2}>
                {session.title}
              </Text>
              {session.subtitle ? (
                <Text style={[styles.sub, { color: p.secondary }]} numberOfLines={1}>
                  {session.subtitle}
                </Text>
              ) : null}
              <Text style={[styles.app, { color: p.secondary }]}>{session.app}</Text>
            </View>
          </View>

          <Scrubber
            position={positionNow(session)}
            duration={session.dur_ms}
            enabled={hasCap(session, 'seek')}
            onSeek={(ms) => media('seek_to', { pos_ms: ms })}
          />

          <View style={styles.transport}>
            <Btn p={p} icon="prev" on={hasCap(session, 'prev')} onPress={() => media('prev')} />
            <Btn p={p} icon="back10" on={hasCap(session, 'seek')} onPress={() => media('seek_by', { delta_ms: -10_000 })} />
            <Btn
              p={p}
              big
              icon={session.playing ? 'pause' : 'play'}
              on={hasCap(session, 'play_pause')}
              onPress={() => media('play_pause')}
            />
            <Btn p={p} icon="fwd10" on={hasCap(session, 'seek')} onPress={() => media('seek_by', { delta_ms: 10_000 })} />
            <Btn p={p} icon="next" on={hasCap(session, 'next')} onPress={() => media('next')} />
          </View>

          <View style={styles.actions}>
            {hasCap(session, 'skip_intro') ? <Pill p={p} label="Skip intro" onPress={() => media('skip_intro')} /> : null}
            {hasCap(session, 'next_episode') ? (
              <Pill p={p} label="Next episode" onPress={() => media('next_episode')} />
            ) : null}
            {hasCap(session, 'subtitles') ? <Pill p={p} label="Subtitles" onPress={() => media('toggle_subtitles')} /> : null}
            <Pill p={p} label="Fullscreen" onPress={() => media('fullscreen')} />
          </View>
        </>
      ) : (
        <Text style={[styles.nothing, { color: p.secondary }]}>Nothing is playing on {computer.name}.</Text>
      )}

      <View style={styles.volume}>
        <Btn p={p} icon="volDown" on={live} onPress={() => key('volume_down')} />
        <Btn p={p} icon="mute" on={live} onPress={() => key('mute')} />
        <Btn p={p} icon="volUp" on={live} onPress={() => key('volume_up')} />
      </View>

      <GesturePad
        onTap={() => (session ? media('play_pause') : key('play_pause'))}
        onSeek={(d) => media('seek_by', { delta_ms: d })}
        onVolume={(up) => key(up ? 'volume_up' : 'volume_down')}
        onActive={setPadActive}
      />
    </ScrollView>
  );
}

function Btn({ p, icon, on, big, onPress }: { p: Palette; icon: IconName; on: boolean; big?: boolean; onPress: () => void }) {
  return (
    <Pressable
      disabled={!on}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        big ? styles.bigBtn : styles.btn,
        { backgroundColor: big ? p.text : 'transparent', opacity: !on ? 0.3 : pressed ? 0.6 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={icon}
    >
      <Icon name={icon} size={big ? 30 : 24} color={big ? p.bg : p.text} />
    </Pressable>
  );
}

function Pill({ p, label, onPress }: { p: Palette; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.pill, { backgroundColor: p.card, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: p.text, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

function Empty({ p, title, body, children }: { p: Palette; title: string; body: string; children?: React.ReactNode }) {
  return (
    <View style={[styles.empty, { backgroundColor: p.bg }]}>
      <Icon name="bed" size={48} color={p.secondary} />
      <Text style={[styles.title, { color: p.text, textAlign: 'center' }]}>{title}</Text>
      <Text style={[styles.sub, { color: p.secondary, textAlign: 'center' }]}>{body}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 16, flexGrow: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusLink: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 13 },
  error: { fontSize: 13 },
  chips: { gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, maxWidth: 180 },
  nowPlaying: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  art: { width: 88, height: 88, borderRadius: 12 },
  title: { fontSize: 20, fontWeight: '600' },
  sub: { fontSize: 15, marginTop: 2 },
  app: { fontSize: 13, marginTop: 4 },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  btn: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 26 },
  bigBtn: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 38 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  volume: { flexDirection: 'row', justifyContent: 'space-around' },
  nothing: { fontSize: 15, textAlign: 'center', marginVertical: 24 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  primary: { marginTop: 12, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 14 },
  primaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
});
