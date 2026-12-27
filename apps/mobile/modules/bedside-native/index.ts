import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

/** A Bedside agent found on the Wi-Fi (`_bedside._tcp`). */
export type DiscoveredService = {
  /** Bonjour / NSD service instance name; the key that onServiceLost reports. */
  name: string;
  /** IPv4 address when there is one, else a host name like `Mac.local`. */
  host: string;
  port: number;
  /** TXT `fp`: SHA-256 hex (lowercase) of the agent's certificate. */
  fp?: string;
  /** TXT `os`: 'mac' | 'windows'. */
  os?: string;
  /** TXT `name`: the computer's display name, when the agent sets it. */
  displayName?: string;
};

/** An Android TV or Google TV found on the Wi-Fi (`_androidtvremote2._tcp`). */
export type DiscoveredTv = {
  /** The TV's name, e.g. "Living Room TV"; the key that onTvLost reports. */
  name: string;
  host: string;
  /** The remote service's port (6466). */
  port: number;
  /** TXT `bt`: the TV's Bluetooth MAC, a stable id when its address changes. */
  bt?: string;
};

export type NowPlaying = {
  title: string;
  subtitle?: string;
  /** http(s) or data: URL. */
  artworkUrl?: string;
  durationMs: number;
  positionMs: number;
  playing: boolean;
};

export type RemoteCommand =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'next'
  | 'prev'
  | 'skip_fwd'
  | 'skip_back'
  | 'seek_to';

export type RemoteCommandEvent = { command: RemoteCommand; positionMs?: number };
export type VolumeButtonEvent = { direction: 'up' | 'down' };

export type BedsideNativeEvents = {
  onService: (e: DiscoveredService) => void;
  onServiceLost: (e: { name: string }) => void;
  onTv: (e: DiscoveredTv) => void;
  onTvLost: (e: { name: string }) => void;
  onRemoteCommand: (e: RemoteCommandEvent) => void;
  onVolumeButton: (e: VolumeButtonEvent) => void;
  onHeartbeat: () => void;
};

interface BedsideNativeModule {
  startDiscovery(): void;
  stopDiscovery(): void;
  wake(macs: string[]): Promise<void>;
  setNowPlaying(info: NowPlaying): void;
  clearNowPlaying(): void;
  setRemoteControlsEnabled(enabled: boolean): void;
  setVolumeButtonsEnabled(enabled: boolean): void;
  setAppIcon(name: string | null): Promise<boolean>;
  addListener<K extends keyof BedsideNativeEvents>(
    event: K,
    listener: BedsideNativeEvents[K],
  ): EventSubscription;
}

/** Null on web (and in Expo Go): every call below then does nothing. */
const native = requireOptionalNativeModule<BedsideNativeModule>('BedsideNative');

const noSubscription: EventSubscription = { remove() {} };

function addListener<K extends keyof BedsideNativeEvents>(
  event: K,
  listener: BedsideNativeEvents[K],
): EventSubscription {
  return native ? native.addListener(event, listener) : noSubscription;
}

export const BedsideNative = {
  /** False on web: the calls are safe but do nothing. */
  isAvailable: native != null,

  // Discovery (computers and TVs; TVs come as onTv / onTvLost)
  startDiscovery(): void {
    native?.startDiscovery();
  },
  stopDiscovery(): void {
    native?.stopDiscovery();
  },

  /** Wake-on-LAN magic packet to 255.255.255.255 (and directed broadcasts), ports 9 and 7. */
  wake(macs: string[]): Promise<void> {
    return native ? native.wake(macs) : Promise.resolve();
  },

  // Now playing / lock screen
  setNowPlaying(info: NowPlaying): void {
    native?.setNowPlaying(info);
  },
  clearNowPlaying(): void {
    native?.clearNowPlaying();
  },
  setRemoteControlsEnabled(enabled: boolean): void {
    native?.setRemoteControlsEnabled(enabled);
  },

  // Volume buttons
  setVolumeButtonsEnabled(enabled: boolean): void {
    native?.setVolumeButtonsEnabled(enabled);
  },

  /** iOS: silent alternate icon change. Android and web: resolves false. */
  setAppIcon(name: string | null): Promise<boolean> {
    return native ? native.setAppIcon(name) : Promise.resolve(false);
  },

  addListener,
  onService: (listener: BedsideNativeEvents['onService']) => addListener('onService', listener),
  onServiceLost: (listener: BedsideNativeEvents['onServiceLost']) =>
    addListener('onServiceLost', listener),
  onTv: (listener: BedsideNativeEvents['onTv']) => addListener('onTv', listener),
  onTvLost: (listener: BedsideNativeEvents['onTvLost']) => addListener('onTvLost', listener),
  onRemoteCommand: (listener: BedsideNativeEvents['onRemoteCommand']) =>
    addListener('onRemoteCommand', listener),
  onVolumeButton: (listener: BedsideNativeEvents['onVolumeButton']) =>
    addListener('onVolumeButton', listener),
  /** Android: each second while lock screen controls or volume buttons are on. */
  onHeartbeat: (listener: BedsideNativeEvents['onHeartbeat']) =>
    addListener('onHeartbeat', listener),
};

export default BedsideNative;
