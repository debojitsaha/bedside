// Theme switching as a radial reveal: the new theme spreads as a circle from
// the tap until it covers the screen (450 ms, ease-out).
//
// Native: the screen is snapshotted (react-native-view-shot) into an overlay,
// the theme changes underneath, the new screen is snapshotted too, and that
// second image is uncovered by a growing circle (a rounded view with
// overflow hidden whose size, position and inner offset animate on the UI
// thread). Then both images go. Web: the View Transitions API does the same
// with a clip-path circle. No snapshot and no View Transitions: a circle in
// the new background colour wipes the screen. Reduce Motion: a crossfade.
//
//   const reveal = useThemeTransition();
//   reveal({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }, () => setTheme(name), nextBg);
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '../../lib/theme';
import { EASE_OUT } from './presets';
import { release, snapshot, viewTransition, type Point } from './snapshot';

export type { Point };
export type ThemeTransition = (at: Point | null, apply: () => void, nextBg?: string) => void;

const DURATION = 450;
const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

const Ctx = createContext<ThemeTransition>((_at, apply) => apply());

/** The tap point of a press event, for useThemeTransition(). */
export function pointOf(e: GestureResponderEvent | undefined): Point | null {
  if (!e) return null;
  const { pageX, pageY } = e.nativeEvent;
  return Number.isFinite(pageX) && Number.isFinite(pageY) ? { x: pageX, y: pageY } : null;
}

const frames = (n: number) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left <= 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    setTimeout(() => step(n), 0);
  });

interface Layer {
  mode: 'reveal' | 'fade' | 'wipe';
  old: string | null;
  next: string | null;
  wipe: string | null;
}

export function ThemeTransitionProvider({ children }: { children: ReactNode }) {
  const { colors, transitionRef } = useTheme();
  const reduced = useReducedMotion();
  const content = useRef<ComponentRef<typeof View>>(null);
  const size = useRef({ w: 0, h: 0 });
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [layer, setLayerState] = useState<Layer | null>(null);
  const layerRef = useRef<Layer | null>(null);
  const busy = useRef(false);
  const onLoaded = useRef<{ old?: () => void; next?: () => void }>({});

  const progress = useSharedValue(0);
  const fade = useSharedValue(1);
  const cx = useSharedValue(0);
  const cy = useSharedValue(0);
  const radius = useSharedValue(0);

  const setLayer = (l: Layer | null) => {
    layerRef.current = l;
    setLayerState(l);
  };

  const finish = useCallback(() => {
    const l = layerRef.current;
    if (l) {
      release(l.old);
      release(l.next);
    }
    setLayer(null);
    busy.current = false;
  }, []);

  const fadeAway = useCallback(
    (ms: number) => {
      fade.value = withTiming(0, { duration: ms }, () => scheduleOnRN(finish));
    },
    [fade, finish],
  );

  /** Waits for an overlay image to draw (or gives up after 500 ms). */
  const waitFor = (key: 'old' | 'next', show: () => void) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 500);
      onLoaded.current[key] = () => {
        clearTimeout(t);
        resolve();
      };
      show();
    });

  const run = useCallback<ThemeTransition>(
    async (at, apply, nextBg) => {
      const { w, h } = size.current;
      const pt = at ?? { x: w / 2, y: h / 2 };
      if (busy.current || w === 0) return apply();
      if (viewTransition(pt, apply, DURATION, reduced)) return;
      busy.current = true;
      cx.value = pt.x;
      cy.value = pt.y;
      radius.value = Math.hypot(Math.max(pt.x, w - pt.x), Math.max(pt.y, h - pt.y));
      progress.value = 0;
      fade.value = 1;

      const old = await snapshot(content.current);
      if (!old) {
        if (reduced || !nextBg) {
          busy.current = false;
          return apply();
        }
        setLayer({ mode: 'wipe', old: null, next: null, wipe: nextBg });
        await frames(1);
        const covered = () => {
          apply();
          frames(2).then(() => fadeAway(160));
        };
        progress.value = withTiming(1, { duration: DURATION, easing: EASE_OUT }, () => scheduleOnRN(covered));
        return;
      }

      await waitFor('old', () => setLayer({ mode: reduced ? 'fade' : 'reveal', old, next: null, wipe: null }));
      apply();
      await frames(3);
      if (reduced) return fadeAway(240);

      const next = await snapshot(content.current);
      if (!next) return fadeAway(240);
      await waitFor('next', () => setLayer({ ...(layerRef.current as Layer), next }));
      progress.value = withTiming(1, { duration: DURATION, easing: EASE_OUT }, () => scheduleOnRN(finish));
    },
    [reduced, fadeAway, finish],
  );

  useEffect(() => {
    transitionRef.current = run;
    return () => {
      transitionRef.current = null;
    };
  }, [run, transitionRef]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const circle = useAnimatedStyle(() => {
    const s = radius.value * progress.value;
    return { left: cx.value - s, top: cy.value - s, width: s * 2, height: s * 2, borderRadius: s };
  });
  const inner = useAnimatedStyle(() => {
    const s = radius.value * progress.value;
    return { left: s - cx.value, top: s - cy.value };
  });

  const full = { position: 'absolute', left: 0, top: 0, width: dims.w, height: dims.h } as const;
  return (
    <Ctx.Provider value={run}>
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          size.current = { w: width, h: height };
          setDims({ w: width, h: height });
        }}
      >
        <View ref={content} collapsable={false} style={{ flex: 1, backgroundColor: colors.bg }}>
          {children}
        </View>
        {layer ? (
          <Animated.View style={[FILL, fadeStyle]}>
            {layer.old ? (
              <Image
                source={{ uri: layer.old }}
                style={full}
                fadeDuration={0}
                onLoad={() => onLoaded.current.old?.()}
                onError={() => onLoaded.current.old?.()}
              />
            ) : null}
            {layer.mode === 'wipe' ? <Animated.View style={[{ position: 'absolute', backgroundColor: layer.wipe ?? colors.bg }, circle]} /> : null}
            {layer.next ? (
              <Animated.View style={[{ position: 'absolute', overflow: 'hidden' }, circle]}>
                <Animated.Image
                  source={{ uri: layer.next }}
                  style={[full, inner]}
                  fadeDuration={0}
                  onLoad={() => onLoaded.current.next?.()}
                  onError={() => onLoaded.current.next?.()}
                />
              </Animated.View>
            ) : null}
          </Animated.View>
        ) : null}
      </View>
    </Ctx.Provider>
  );
}

/** Run a theme change as a radial reveal from `at` (null: the centre). */
export function useThemeTransition(): ThemeTransition {
  return useContext(Ctx);
}
