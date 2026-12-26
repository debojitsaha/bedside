// Shared motion settings: springs, durations and the entering / exiting
// animations used by screens and states. Fades ignore Reduce Motion on
// purpose (ReduceMotion.Never): with Reduce Motion on, movement is dropped
// and a plain fade is what's left.
import { Easing, FadeIn, FadeOut, Keyframe, ReduceMotion } from 'react-native-reanimated';

import { demo } from '../../lib/demo';

/** Web screenshot mode: entrances are skipped so captures show the settled screen. */
export const STILL = demo !== null;

export const SPRING_PRESS = { damping: 20, stiffness: 420, mass: 0.6 } as const;
export const SPRING_RELEASE = { damping: 13, stiffness: 260, mass: 0.6 } as const;
export const SPRING_SHEET = { damping: 22, stiffness: 220, mass: 0.9 } as const;
export const SPRING_SNAP = { damping: 18, stiffness: 240, mass: 0.7 } as const;

export const EASE_OUT = Easing.out(Easing.cubic);

export const fadeIn = (ms = 220) => FadeIn.duration(ms).reduceMotion(ReduceMotion.Never);
export const fadeOut = (ms = 160) => FadeOut.duration(ms).reduceMotion(ReduceMotion.Never);

/** A state or screen arriving: fade, rise 10 and settle from 98% (fade only with Reduce Motion). */
export function enterState(reduced: boolean, ms = 300) {
  if (reduced) return fadeIn(200);
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 10 }, { scale: 0.98 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: EASE_OUT },
  }).duration(ms);
}

/** A state leaving: a quick fade with a slight shrink. */
export function exitState(reduced: boolean, ms = 180) {
  if (reduced) return fadeOut(150);
  return new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 0.98 }] },
  }).duration(ms);
}
