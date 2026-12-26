// Every link that opens the app passes through here first (native only).
// bedside://do/<action> is queued for lib/effects.tsx and shows the remote;
// other links (bedside://pair?…) route as usual.
import { parseDeepAction, queueDeepAction } from '../lib/deepActions';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const action = parseDeepAction(path);
    if (action) {
      queueDeepAction(action);
      return '/';
    }
  } catch {
    // Fall through to normal routing.
  }
  return path;
}
