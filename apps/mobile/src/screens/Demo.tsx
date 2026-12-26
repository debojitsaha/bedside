// Renders one screen for the web screenshot mode; see lib/demo.ts.
import { ConnectionContext, useConnection } from '../lib/connectionContext';
import type { DemoScreen } from '../lib/demo';
import { Appearance } from './Appearance';
import { Home } from './Home';
import { Match } from './Match';
import { Scan } from './Scan';
import { Settings } from './Settings';
import { Trackpad } from './Trackpad';
import { TypeIt } from './TypeIt';

/** Home while connected but before the first state frame: the skeleton. */
function Loading() {
  const conn = useConnection();
  return (
    <ConnectionContext.Provider value={{ ...conn, synced: false }}>
      <Home />
    </ConnectionContext.Provider>
  );
}

export function Demo({ screen }: { screen: DemoScreen }) {
  switch (screen) {
    case 'loading':
      return <Loading />;
    case 'scan':
    case 'nearby':
      return <Scan camera={false} />;
    case 'trackpad':
      return <Trackpad />;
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
      // welcome, guide, remote-*, idle, offline and the sheets (sleep, speed,
      // audio, upnext, search): Home picks from the mock state, the screens open their sheet.
      return <Home />;
  }
}
