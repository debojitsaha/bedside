// One icon component, two sets picked in Appearance: Material Symbols Rounded
// (filled, SVG paths generated into materialIcons.ts) and Lucide. Lucide icons
// are imported one file each so the bundle carries only these.
import type { LucideIcon } from 'lucide-react-native';
import LChevronDown from 'lucide-react-native/icons/chevron-down';
import LSettings from 'lucide-react-native/icons/settings';
import LClapperboard from 'lucide-react-native/icons/clapperboard';
import LRotateCcw from 'lucide-react-native/icons/rotate-ccw';
import LRotateCw from 'lucide-react-native/icons/rotate-cw';
import LPlay from 'lucide-react-native/icons/play';
import LPause from 'lucide-react-native/icons/pause';
import LFastForward from 'lucide-react-native/icons/fast-forward';
import LSkipForward from 'lucide-react-native/icons/skip-forward';
import LSkipBack from 'lucide-react-native/icons/skip-back';
import LCaptions from 'lucide-react-native/icons/captions';
import LMaximize from 'lucide-react-native/icons/maximize';
import LMinimize from 'lucide-react-native/icons/minimize';
import LPointer from 'lucide-react-native/icons/pointer';
import LVolume1 from 'lucide-react-native/icons/volume-1';
import LVolume2 from 'lucide-react-native/icons/volume-2';
import LVolumeX from 'lucide-react-native/icons/volume-x';
import LCirclePlay from 'lucide-react-native/icons/circle-play';
import LHand from 'lucide-react-native/icons/hand';
import LLock from 'lucide-react-native/icons/lock';
import LX from 'lucide-react-native/icons/x';
import LFlashlight from 'lucide-react-native/icons/flashlight';
import LQrCode from 'lucide-react-native/icons/qr-code';
import LKeyboard from 'lucide-react-native/icons/keyboard';
import LLaptop from 'lucide-react-native/icons/laptop';
import LMonitor from 'lucide-react-native/icons/monitor';
import LPlus from 'lucide-react-native/icons/plus';
import LRefreshCw from 'lucide-react-native/icons/refresh-cw';
import LUnplug from 'lucide-react-native/icons/unplug';
import LPopcorn from 'lucide-react-native/icons/popcorn';
import LPuzzle from 'lucide-react-native/icons/puzzle';
import LWifiOff from 'lucide-react-native/icons/wifi-off';
import LChevronLeft from 'lucide-react-native/icons/chevron-left';
import LPalette from 'lucide-react-native/icons/palette';
import LVibrate from 'lucide-react-native/icons/vibrate';
import LTimer from 'lucide-react-native/icons/timer';
import LMoon from 'lucide-react-native/icons/moon';
import LInfo from 'lucide-react-native/icons/info';
import LCode from 'lucide-react-native/icons/code';
import LChevronRight from 'lucide-react-native/icons/chevron-right';
import LCircleCheck from 'lucide-react-native/icons/circle-check';
import LCheck from 'lucide-react-native/icons/check';
import LMoveHorizontal from 'lucide-react-native/icons/move-horizontal';
import LMoveVertical from 'lucide-react-native/icons/move-vertical';
import LMousePointerClick from 'lucide-react-native/icons/mouse-pointer-click';
import LFlag from 'lucide-react-native/icons/flag';
import LSearch from 'lucide-react-native/icons/search';
import LGauge from 'lucide-react-native/icons/gauge';
import LLanguages from 'lucide-react-native/icons/languages';
import LListVideo from 'lucide-react-native/icons/list-video';
import LMouse from 'lucide-react-native/icons/mouse';
import LPower from 'lucide-react-native/icons/power';
import LTrash2 from 'lucide-react-native/icons/trash-2';
import LWifi from 'lucide-react-native/icons/wifi';
import LTv from 'lucide-react-native/icons/tv';
import LHouse from 'lucide-react-native/icons/house';
import LUndo2 from 'lucide-react-native/icons/undo-2';
import LChevronUp from 'lucide-react-native/icons/chevron-up';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../lib/theme';
import { MATERIAL_ICONS, MATERIAL_VIEWBOX } from './materialIcons';

export type IconName = keyof typeof MATERIAL_ICONS;

const LUCIDE: Record<IconName, LucideIcon> = {
  chev: LChevronDown,
  gear: LSettings,
  film: LClapperboard,
  b10: LRotateCcw,
  f10: LRotateCw,
  play: LPlay,
  pause: LPause,
  skip: LFastForward,
  next: LSkipForward,
  prev: LSkipBack,
  cc: LCaptions,
  full: LMaximize,
  fullx: LMinimize,
  tap: LPointer,
  vd: LVolume1,
  vu: LVolume2,
  mute: LVolumeX,
  playc: LCirclePlay,
  swipe: LHand,
  lock: LLock,
  close: LX,
  flash: LFlashlight,
  qr: LQrCode,
  kb: LKeyboard,
  laptop: LLaptop,
  monitor: LMonitor,
  add: LPlus,
  refresh: LRefreshCw,
  unplug: LUnplug,
  popcorn: LPopcorn,
  puzzle: LPuzzle,
  wifioff: LWifiOff,
  back: LChevronLeft,
  palette: LPalette,
  vib: LVibrate,
  timer: LTimer,
  moon: LMoon,
  info: LInfo,
  code: LCode,
  right: LChevronRight,
  check: LCircleCheck,
  tick: LCheck,
  lr: LMoveHorizontal,
  ud: LMoveVertical,
  dbl: LMousePointerClick,
  flag: LFlag,
  search: LSearch,
  speed: LGauge,
  lang: LLanguages,
  list: LListVideo,
  mouse: LMouse,
  power: LPower,
  trash: LTrash2,
  wifi: LWifi,
  tv: LTv,
  home: LHouse,
  ret: LUndo2,
  up: LChevronUp,
  left: LChevronLeft,
};

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { icons, colors } = useTheme();
  const c = color ?? colors.fg;
  if (icons === 'lucide') {
    const L = LUCIDE[name];
    return <L size={size} color={c} strokeWidth={2.2} />;
  }
  return (
    <Svg width={size} height={size} viewBox={MATERIAL_VIEWBOX}>
      <Path d={MATERIAL_ICONS[name]} fill={c} />
    </Svg>
  );
}
