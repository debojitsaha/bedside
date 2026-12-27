// The TV remote: power, back, home and the number pad on top, a D-pad with OK,
// volume and channel rockers either side of play / pause, and a row of apps
// opened by link. Connects while it shows, like the computer remote.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { APPS, digitKey, Key, type KeyCode } from '@bedside/tv';
import type { IconName } from '../components/Icon';
import { PressableScale } from '../components/motion/PressableScale';
import { Circle, IconButton, Pill, Screen, Sheet, Text } from '../components/ui';
import { useHaptics } from '../lib/settings';
import { useTheme } from '../lib/theme';
import { closeTv, openApp, openTv, reconnectTv, sendKey, useTv } from '../lib/tv';

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

/** Two buttons stacked on a pill, like a remote's volume and channel rockers. */
function Rocker({ label, up, down, onUp, onDown, children }: { label: string; up: IconName; down: IconName; onUp: () => void; onDown: () => void; children?: string }) {
  return (
    <View className="items-center gap-1.5 rounded-full bg-card p-1.5">
      <IconButton icon={up} label={`${label} up`} size={50} variant="bg" repeat onPress={onUp} />
      <Text size={11} weight={700} tone="muted" caps>
        {children ?? label}
      </Text>
      <IconButton icon={down} label={`${label} down`} size={50} variant="bg" repeat onPress={onDown} />
    </View>
  );
}

export function TvRemote({ fp }: { fp: string }) {
  const { colors } = useTheme();
  const { tick, thud } = useHaptics();
  const { tvs, status, error, on, volume } = useTv();
  const tv = tvs.find((t) => t.fp === fp);
  const [numbers, setNumbers] = useState(false);

  useEffect(() => {
    if (!tv) return;
    openTv(tv);
    return closeTv;
  }, [tv]);

  const press = (key: KeyCode) => () => {
    tick();
    sendKey(key);
  };

  const state =
    status === 'connected'
      ? on === false
        ? 'Standby'
        : volume
          ? volume.muted
            ? 'Connected · muted'
            : `Connected · volume ${volume.level}`
          : 'Connected'
      : status === 'offline'
        ? (error ?? "Can't reach the TV. Retrying…")
        : 'Connecting…';
  const dot = status === 'connected' ? colors.good : status === 'offline' ? colors.bad : colors.muted;

  return (
    <Screen>
      <View className="mb-5 flex-row items-center gap-3">
        <IconButton icon="back" label="Back to Bedside" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View className="flex-1">
          <Text size={18} weight={700} numberOfLines={1}>
            {tv?.name ?? 'TV'}
          </Text>
          <View className="flex-row items-center gap-1.5">
            <Circle size={7} style={{ backgroundColor: dot }} />
            <Text size={12} tone={status === 'offline' ? 'bad' : 'muted'} numberOfLines={1} style={{ flexShrink: 1 }} accessibilityLiveRegion="polite">
              {state}
            </Text>
          </View>
        </View>
        <IconButton icon="power" label="Power" iconColor={colors.bad} onPress={() => (thud(), sendKey(Key.POWER))} />
      </View>

      {status === 'offline' ? <Pill label="Reconnect now" icon="refresh" className="mb-4" onPress={() => (tick(), reconnectTv())} /> : null}

      <View className="flex-row justify-between">
        <IconButton icon="ret" label="Back" size={50} onPress={press(Key.BACK)} />
        <IconButton icon="home" label="Home" size={50} onPress={press(Key.HOME)} />
        <IconButton icon="mute" label="Mute" size={50} onPress={press(Key.MUTE)} />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Number pad"
          onPress={() => (tick(), setNumbers(true))}
          className="h-[50px] items-center justify-center rounded-full bg-card px-4"
        >
          <Text weight={700}>123</Text>
        </PressableScale>
      </View>

      <View className="flex-1 items-center justify-center">
        <View className="h-[236px] w-[236px] items-center justify-center rounded-full bg-card">
          <View className="absolute top-2">
            <IconButton icon="up" label="Up" size={50} variant="card" repeat onPress={press(Key.DPAD_UP)} />
          </View>
          <View className="absolute bottom-2">
            <IconButton icon="chev" label="Down" size={50} variant="card" repeat onPress={press(Key.DPAD_DOWN)} />
          </View>
          <View className="absolute left-2">
            <IconButton icon="left" label="Left" size={50} variant="card" repeat onPress={press(Key.DPAD_LEFT)} />
          </View>
          <View className="absolute right-2">
            <IconButton icon="right" label="Right" size={50} variant="card" repeat onPress={press(Key.DPAD_RIGHT)} />
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="OK"
            onPress={() => (thud(), sendKey(Key.DPAD_CENTER))}
            className="h-[96px] w-[96px] items-center justify-center rounded-full bg-accent"
          >
            <Text size={20} weight={800} tone="on-accent">
              OK
            </Text>
          </PressableScale>
        </View>
      </View>

      <View className="mb-5 flex-row items-center justify-between">
        <Rocker label="Volume" up="vu" down="vd" onUp={press(Key.VOLUME_UP)} onDown={press(Key.VOLUME_DOWN)}>
          Vol
        </Rocker>
        <IconButton icon="play" label="Play or pause" size={68} variant="accent" onPress={() => (thud(), sendKey(Key.PLAY_PAUSE))} />
        <Rocker label="Channel" up="up" down="chev" onUp={press(Key.CHANNEL_UP)} onDown={press(Key.CHANNEL_DOWN)}>
          CH
        </Rocker>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="grow-0" contentContainerClassName="gap-2.5">
        {Object.values(APPS).map((app) => (
          <Pill
            key={app.link}
            label={app.name}
            onPress={() => {
              tick();
              openApp(app.link);
            }}
          />
        ))}
      </ScrollView>

      <Sheet visible={numbers} onClose={() => setNumbers(false)} title="Numbers">
        <View className="flex-row flex-wrap justify-between gap-y-2.5">
          {DIGITS.map((d) => (
            <PressableScale
              key={d}
              accessibilityRole="button"
              accessibilityLabel={String(d)}
              onPress={press(digitKey(d))}
              wrapperStyle={{ width: '31%', marginLeft: d === 0 ? '34.5%' : 0, marginRight: d === 0 ? '34.5%' : 0 }}
              className="h-14 items-center justify-center rounded-[18px] bg-bg"
            >
              <Text size={22} weight={700} tabular>
                {d}
              </Text>
            </PressableScale>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
