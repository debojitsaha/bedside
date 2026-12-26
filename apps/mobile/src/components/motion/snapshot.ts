// Web side of the theme reveal. Snapshots aren't available here (view-shot
// would need html2canvas), but browsers with the View Transitions API can
// do the real thing: the old page is kept as an image, the new theme is
// rendered, and the new layer is uncovered by a growing clip-path circle.
import type { ComponentRef } from 'react';
import type { View } from 'react-native';

// react-dom ships no types here; only flushSync is needed.
const { flushSync } = require('react-dom') as { flushSync: (fn: () => void) => void };

export type Point = { x: number; y: number };

export async function snapshot(_view: ComponentRef<typeof View> | null): Promise<string | null> {
  return null;
}

export function release(_uri: string | null) {}

const CLASS = 'bedside-radial';
let styled = false;

/** Runs `apply` inside a view transition; false when the browser can't. */
export function viewTransition(at: Point, apply: () => void, duration: number, reduced: boolean): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (typeof doc.startViewTransition !== 'function') return false;
  if (!styled) {
    const s = document.createElement('style');
    s.textContent = `html.${CLASS}::view-transition-old(root),html.${CLASS}::view-transition-new(root){animation:none;mix-blend-mode:normal}`;
    document.head.appendChild(s);
    styled = true;
  }
  const root = document.documentElement;
  // Reduce Motion: the browser's default crossfade.
  if (!reduced) root.classList.add(CLASS);
  const t = doc.startViewTransition(() => flushSync(apply));
  if (!reduced) {
    const r = Math.hypot(Math.max(at.x, window.innerWidth - at.x), Math.max(at.y, window.innerHeight - at.y));
    t.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${at.x}px ${at.y}px)`, `circle(${r}px at ${at.x}px ${at.y}px)`] },
          { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {});
  }
  t.finished.finally(() => root.classList.remove(CLASS)).catch(() => {});
  return true;
}
