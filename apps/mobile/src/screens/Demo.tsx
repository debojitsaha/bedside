// Renders one screen for the web screenshot mode; see lib/demo.ts.
import type { DemoScreen } from '../lib/demo';
import { Appearance } from './Appearance';
import { Home } from './Home';
import { Match } from './Match';
import { Scan } from './Scan';
import { Settings } from './Settings';
import { TypeIt } from './TypeIt';

export function Demo({ screen }: { screen: DemoScreen }) {
  switch (screen) {
    case 'scan':
      return <Scan camera={false} />;
    case 'type':
      return <TypeIt initialAddr="192.168.1.24" initialPin="4821" autoFocus={false} />;
    case 'match':
      return <Match />;
    case 'switcher':
      return <Home sheetOpen />;
    case 'settings':
      return <Settings />;
    case 'appearance':
      return <Appearance toastOnOpen />;
    default:
      // welcome, guide, remote-netflix, remote-youtube, idle, offline: Home picks from the mock state.
      return <Home />;
  }
}
