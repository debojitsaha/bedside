// The connection's shape and context, apart from the provider so the
// effects that run inside it (lib/effects.tsx) can use it without an import cycle.
import { createContext, useContext } from 'react';

import type { ClientMsg, SessionState } from '@bedside/protocol';
import type { DiscoveredService } from '../../modules/bedside-native';
import type { Computer } from './storage';

/**
 * unpaired: no computers saved. idle: computers saved, none chosen (the user
 * disconnected). offline: chosen computer unreachable, retrying.
 */
export type Status = 'unpaired' | 'idle' | 'connecting' | 'connected' | 'offline' | 'unsupported';

export interface VolumeState {
  level: number;
  muted: boolean;
}
export interface ExtensionState {
  connected: boolean;
  browser?: string;
}
export interface SleepState {
  ends_at: number | null;
  end_of_episode?: boolean;
}

/** A typed-in pairing: address and PIN known, certificate seen (fp) once the socket opens. */
export interface PendingPair {
  addr: string;
  /** What to call the computer until it says its name. */
  name: string;
  pin: string;
  fp: string | null;
  error: string | null;
  /** Fingerprint the computer advertised on the Wi-Fi: when the certificate matches it, the code check is skipped. */
  expectedFp?: string;
}

export interface Connection {
  status: Status;
  /** The computer the remote controls, if any. */
  computer: Computer | null;
  computers: Computer[];
  sessions: SessionState[];
  error: string | null;
  volume: VolumeState | null;
  extension: ExtensionState | null;
  sleep: SleepState | null;
  /** Optional agent features from welcome: volume, sleep, open, trackpad. */
  features: string[];
  /** Saved computers by fp: true = seen on the Wi-Fi, false = discovery ran a while without seeing it; missing = unknown. */
  online: Record<string, boolean>;
  /** Computers found on the Wi-Fi while discovery runs. */
  discovered: DiscoveredService[];
  /** Start looking for computers; call the returned function to stop. Several screens may ask at once. */
  startDiscovery: () => () => void;
  /** The first state frame since connecting has arrived. */
  synced: boolean;
  pending: PendingPair | null;
  send: (m: ClientMsg) => void;
  /** Save a computer from its pairing QR code and switch to it. */
  pair: (c: Computer) => Promise<void>;
  /** Typed pairing, step 1: open the address and show its certificate's match code. */
  pairManual: (addr: string, pin: string, expectedFp?: string, name?: string) => void;
  /** Step 2, after the codes match: send the PIN. Resolves true once paired. */
  confirmPair: () => Promise<boolean>;
  cancelPair: () => void;
  /** Switch to a saved computer. */
  connectTo: (fp: string) => Promise<void>;
  /** Drop the connection now and retry straight away. */
  reconnect: () => void;
  /** Stop controlling any computer; saved ones stay. */
  disconnect: () => Promise<void>;
  /** Remove a saved computer. */
  forget: (fp: string) => Promise<void>;
  /** Connect to the computer used last (or the only / first saved one) when none is chosen. False when there is none. */
  resume: () => boolean;
  /** Keep the socket open in the background (lock screen controls and volume buttons are on). */
  setKeepAlive: (on: boolean) => void;
}

export const ConnectionContext = createContext<Connection | null>(null);

export function useConnection(): Connection {
  const c = useContext(ConnectionContext);
  if (!c) throw new Error('useConnection outside ConnectionProvider');
  return c;
}
