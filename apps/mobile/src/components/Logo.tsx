import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../lib/theme';
import { LOGO_FILL_RULE, LOGO_PATHS, LOGO_VIEWBOX } from './logoPaths';

/** The Bedside mark, in the accent color unless told otherwise. */
export function Logo({ size = 84, color }: { size?: number; color?: string }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox={LOGO_VIEWBOX} accessibilityLabel="Bedside">
      {LOGO_PATHS.map((d, i) => (
        <Path key={i} d={d} fill={color ?? colors.accent} fillRule={LOGO_FILL_RULE} />
      ))}
    </Svg>
  );
}
