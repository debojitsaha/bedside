// How many sheets are open right now, so the remote can pause its auto-dim
// while one covers it (a sheet is a Modal: its touches never reach the remote).
import { useEffect, useSyncExternalStore } from 'react';

import { createStore } from './store';

const open = createStore(0);

/** Count this sheet as open while `visible`. */
export function useOverlay(visible: boolean) {
  useEffect(() => {
    if (!visible) return;
    open.set(open.get() + 1);
    return () => open.set(open.get() - 1);
  }, [visible]);
}

/** True while any sheet is open. */
export function useAnyOverlay(): boolean {
  return useSyncExternalStore(open.subscribe, () => open.get() > 0, () => false);
}
