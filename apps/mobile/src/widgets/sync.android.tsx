// Redraws any Bedside widgets on the home screen with the new title.
import { requestWidgetUpdate } from 'react-native-android-widget';

import type { LastPlaying } from '../lib/storage';
import { BedsideWidget, WIDGET_NAMES } from './BedsideWidget';

export function syncWidgets(last: LastPlaying): void {
  for (const name of WIDGET_NAMES) {
    requestWidgetUpdate({ widgetName: name, renderWidget: () => <BedsideWidget name={name} last={last} /> }).catch(() => {});
  }
}
