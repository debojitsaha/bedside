// The widget host asks for a drawing when a widget is added, resized or due an
// update; it runs headless, so it reads the last title from storage.
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { loadLastPlaying } from '../lib/storage';
import { BedsideWidget, WIDGET_NAMES, type WidgetName } from './BedsideWidget';

registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  const name = widgetInfo.widgetName as WidgetName;
  if (!WIDGET_NAMES.includes(name)) return;
  const last = await loadLastPlaying().catch(() => null);
  renderWidget(<BedsideWidget name={name} last={last} />);
});
