// Computers: every paired computer (tap to switch; swipe left for a
// hold-to-forget action, or long-press to forget), Add a computer, and
// Reconnect / hold-to-Disconnect for the active one. While open,
// discovery marks computers online or offline; offline ones that sent their
// MAC addresses get a Wake pill. Below them, TVs: paired ones (tap for the TV
// remote, long-press or swipe to forget), ones found on the Wi-Fi (tap to
// pair) and Add a TV.
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, PanResponder, Platform, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useConnection } from '../lib/connection';
import { useHaptics } from '../lib/settings';
import type { Computer, Tv } from '../lib/storage';
import { useTheme } from '../lib/theme';
import { forgetTv, useFoundTvs, useTv } from '../lib/tv';
import { canWake, useWake } from '../lib/wake';
import { Icon } from './Icon';
import { fadeIn, HoldButton, Skeleton, SPRING_SNAP } from './motion';
import { STILL } from './motion/presets';
import { PressableScale } from './motion/PressableScale';
import { ListGroup, ListRow, Pill, Sheet, Text } from './ui';

function WakePill({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel="Wake" onPress={onPress} className="flex-row items-center gap-1.5 rounded-full bg-card px-3.5 py-2">
      <Icon name="power" size={16} color={colors.accent} />
      <Text size={13} weight={600}>
        Wake
      </Text>
    </PressableScale>
  );
}

const ACTION = 96;

/**
 * A row that slides left to uncover a red hold-to-Forget action. Past the
 * action it meets rubber-band resistance; a tap on an open row closes it.
 */
function SwipeRow({ onForget, children }: { onForget: () => void; children: (guard: (fn: () => void) => () => void) => ReactNode }) {
  const x = useSharedValue(0);
  const open = useRef(false);
  const start = useRef(0);
  const settle = (to: 0 | 1, vx = 0) => {
    open.current = to === 1;
    x.value = withSpring(to ? -ACTION : 0, { ...SPRING_SNAP, velocity: vx * 1000 });
  };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = open.current ? -ACTION : 0;
      },
      onPanResponderMove: (_e, g) => {
        const raw = start.current + g.dx;
        x.value = raw > 0 ? raw * 0.2 : raw < -ACTION ? -ACTION - (-ACTION - raw) * 0.25 : raw;
      },
      onPanResponderRelease: (_e, g) => settle(x.value < -ACTION / 2 || g.vx < -0.5 ? 1 : 0, g.vx),
      onPanResponderTerminate: () => settle(open.current ? 1 : 0),
    }),
  ).current;
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // Hidden until the row moves, so no sliver of red shows at rest.
  const reveal = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-12, -1], [1, 0], 'clamp') }));
  // While open, a tap on the row closes it instead of acting.
  const guard = (fn: () => void) => () => (open.current ? settle(0) : fn());
  return (
    <View>
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, right: 0, width: ACTION, flexDirection: 'row' }, reveal]}>
        <HoldButton
          variant="solid"
          label="Forget"
          holdLabel="Hold…"
          hintLabel="Hold"
          icon="trash"
          wrapperStyle={{ flex: 1 }}
          className="flex-1"
          onConfirm={() => {
            settle(0);
            onForget();
          }}
        />
      </Animated.View>
      <Animated.View style={slide} {...pan.panHandlers}>
        <View className="bg-bg">{children(guard)}</View>
      </Animated.View>
    </View>
  );
}

export function ComputersSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { tick } = useHaptics();
  const { status, computer, computers, online, connectTo, reconnect, disconnect, forget, startDiscovery } = useConnection();
  const wake = useWake();
  const { tvs } = useTv();
  // Listens before discovery starts, so no TV found early is missed.
  const found = useFoundTvs(visible);

  useEffect(() => (visible ? startDiscovery() : undefined), [visible, startDiscovery]);

  // For the first moments after opening, computers whose status discovery
  // hasn't settled show a shimmer instead of a guess.
  const [probing, setProbing] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setProbing(true);
    const t = setTimeout(() => setProbing(false), 2500);
    return () => clearTimeout(t);
  }, [visible]);

  const statusOf = (c: Computer): { text: string; tone: 'good' | 'muted' | 'bad' } => {
    if (computer?.fp === c.fp) {
      if (status === 'connected') return { text: 'Connected', tone: 'good' };
      if (status === 'connecting') return { text: 'Connecting…', tone: 'muted' };
      return { text: 'Offline', tone: 'bad' };
    }
    if (online[c.fp] === true) return { text: 'Online · tap to switch', tone: 'muted' };
    if (online[c.fp] === false) return { text: 'Offline', tone: 'muted' };
    return { text: 'Tap to switch', tone: 'muted' };
  };

  const confirmForget = (c: Computer) => {
    const go = () => forget(c.fp);
    if (Platform.OS === 'web') return go();
    Alert.alert(`Forget ${c.name}?`, 'You can pair it again from the Bedside menu on that computer.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget', style: 'destructive', onPress: go },
    ]);
  };

  const seen = (tv: Tv) => found.some((f) => (tv.bt && f.bt === tv.bt) || f.host === tv.host);
  const unpaired = found.filter((f) => !tvs.some((tv) => (f.bt && tv.bt === f.bt) || tv.host === f.host));

  const confirmForgetTv = (tv: Tv) => {
    const go = () => forgetTv(tv.fp);
    if (Platform.OS === 'web') return go();
    Alert.alert(`Forget ${tv.name}?`, 'You can pair it again with Add a TV.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Computers">
      <ListGroup inset>
        {computers.map((c) => {
          const active = computer?.fp === c.fp;
          const st = statusOf(c);
          const offline = (active && status === 'offline') || (!active && online[c.fp] === false);
          return (
            <SwipeRow key={c.fp} onForget={() => forget(c.fp)}>
              {(guard) => (
                <ListRow
                  icon={c.os === 'windows' ? 'monitor' : 'laptop'}
                  label={c.name}
                  detail={
                    probing && !active && online[c.fp] === undefined ? (
                      <Skeleton width={110} height={10} style={{ marginVertical: 3 }} />
                    ) : (
                      <Animated.View entering={STILL ? undefined : fadeIn(200)}>
                        <Text size={12} tone={st.tone} numberOfLines={1}>
                          {st.text}
                        </Text>
                      </Animated.View>
                    )
                  }
                  right={
                    offline && canWake(c) ? (
                      <WakePill onPress={() => (tick(), onClose(), wake(c))} />
                    ) : active ? (
                      <Icon name="check" size={22} color={colors.accent} />
                    ) : undefined
                  }
                  onPress={guard(() => {
                    tick();
                    if (!active) connectTo(c.fp);
                    onClose();
                  })}
                  onLongPress={() => confirmForget(c)}
                />
              )}
            </SwipeRow>
          );
        })}
        <ListRow
          icon="add"
          label="Add a computer"
          tone="accent"
          onPress={() => {
            onClose();
            router.push('/pair');
          }}
        />
      </ListGroup>
      {computers.length ? (
        <Text size={12} tone="muted" className="ml-4 mt-2">
          Swipe left on a computer to forget it
        </Text>
      ) : null}
      {computer ? (
        <View className="mt-4 flex-row gap-2.5">
          <View className="flex-1">
            <Pill className="w-full" label="Reconnect" icon="refresh" inset onPress={() => (tick(), reconnect(), onClose())} />
          </View>
          <View className="flex-1">
            <HoldButton className="w-full" label="Disconnect" icon="unplug" tone="bad" inset onConfirm={() => (disconnect(), onClose())} />
          </View>
        </View>
      ) : null}
      <ListGroup inset label="TVs" className="mt-6">
        {tvs.map((tv) => (
          <SwipeRow key={tv.fp} onForget={() => forgetTv(tv.fp)}>
            {(guard) => (
              <ListRow
                icon="tv"
                label={tv.name}
                detail={seen(tv) ? 'Online · tap for the remote' : 'Tap for the remote'}
                onPress={guard(() => {
                  tick();
                  onClose();
                  router.push({ pathname: '/tv', params: { fp: tv.fp } });
                })}
                onLongPress={() => confirmForgetTv(tv)}
              />
            )}
          </SwipeRow>
        ))}
        {unpaired.map((f) => (
          <ListRow
            key={f.name}
            icon="tv"
            label={f.name}
            detail="On this Wi-Fi · tap to pair"
            onPress={() => {
              tick();
              onClose();
              router.push({ pathname: '/tv-pair', params: { host: f.host, name: f.name, bt: f.bt ?? '' } });
            }}
          />
        ))}
        <ListRow
          icon="add"
          label="Add a TV"
          tone="accent"
          onPress={() => {
            onClose();
            router.push('/tv-pair');
          }}
        />
      </ListGroup>
    </Sheet>
  );
}
