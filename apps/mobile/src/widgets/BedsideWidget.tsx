// Android home-screen widgets (react-native-android-widget): the Bedside mark,
// the last title seen playing and buttons that open bedside://do/… links.
// Drawn in Midnight Grape dark; the widget host can't read the app's theme.
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import { LOGO_PATHS, LOGO_VIEWBOX } from '../components/logoPaths';
import { MATERIAL_ICONS, MATERIAL_VIEWBOX } from '../components/materialIcons';
import { deepLink, type DeepAction } from '../lib/deepActions';
import type { LastPlaying } from '../lib/storage';

export const WIDGET_NAMES = ['BedsideSmall', 'BedsideMedium'] as const;
export type WidgetName = (typeof WIDGET_NAMES)[number];

const C = { bg: '#0F0B1E', card: '#2A1F4A', fg: '#F2EEFF', muted: '#A49EBA', accent: '#7C5CFF', onAccent: '#FFFFFF' } as const;

const logoSvg = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEWBOX}">${LOGO_PATHS.map(
    (d) => `<path d="${d}" fill="${color}" fill-rule="evenodd"/>`,
  ).join('')}</svg>`;

const iconSvg = (name: keyof typeof MATERIAL_ICONS, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MATERIAL_VIEWBOX}"><path d="${MATERIAL_ICONS[name]}" fill="${color}"/></svg>`;

function Button({ icon, action, label, primary }: { icon: keyof typeof MATERIAL_ICONS; action: DeepAction; label: string; primary?: boolean }) {
  const size = primary ? 48 : 40;
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: deepLink(action) }}
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: primary ? C.accent : C.card,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <SvgWidget svg={iconSvg(icon, primary ? C.onAccent : C.fg)} style={{ width: primary ? 26 : 22, height: primary ? 26 : 22 }} />
    </FlexWidget>
  );
}

function Heading({ last }: { last: LastPlaying | null }) {
  return (
    <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
        <SvgWidget svg={logoSvg(C.accent)} style={{ width: 22, height: 22 }} />
        <TextWidget text="Bedside" style={{ marginLeft: 8, fontSize: 13, fontWeight: '700', color: C.muted }} />
      </FlexWidget>
      <TextWidget
        text={last?.title ?? 'Nothing playing yet'}
        maxLines={2}
        truncate="END"
        style={{ marginTop: 8, fontSize: 15, fontWeight: '700', color: C.fg }}
      />
      {last?.subtitle ? (
        <TextWidget text={last.subtitle} maxLines={1} truncate="END" style={{ marginTop: 2, fontSize: 12, color: C.muted }} />
      ) : null}
    </FlexWidget>
  );
}

export function BedsideWidget({ name, last }: { name: WidgetName; last: LastPlaying | null }) {
  const medium = name === 'BedsideMedium';
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel="Open Bedside"
      style={{
        width: 'match_parent',
        height: 'match_parent',
        backgroundColor: C.bg,
        borderRadius: 24,
        padding: 16,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <Heading last={last} />
      {medium ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 'match_parent' }}>
          <Button icon="prev" action="prev" label="Previous" />
          <Button icon="b10" action="back" label="Jump back" />
          <Button icon="play" action="play_pause" label="Play or pause" primary />
          <Button icon="f10" action="fwd" label="Jump forward" />
          <Button icon="next" action="next" label="Next" />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 'match_parent' }}>
          <Button icon="play" action="play_pause" label="Play or pause" primary />
          <Button icon="skip" action="skip_intro" label="Skip intro" />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
