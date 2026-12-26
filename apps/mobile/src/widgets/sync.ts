// Home-screen widgets only exist on Android (sync.android.ts); iOS widgets are
// static WidgetKit targets.
import type { LastPlaying } from '../lib/storage';

export function syncWidgets(_last: LastPlaying): void {}
