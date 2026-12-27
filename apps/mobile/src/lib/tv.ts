// TVs (Android TV, Google TV, set-top boxes like the Airtel Xstream Box),
// straight from the phone: pairing over TLS 6467 with the code the TV shows,
// then the remote connection on 6466 (configure, set active, pings, keys, app
// links), reconnecting when it drops. Apart from computers: its own storage,
// its own native socket (modules/tv-socket) and its own state, kept here
// outside React; screens read it with useTv(). See docs/TV.md.
import Constants from 'expo-constants';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  appLinkMessage,
  clientCertificate,
  decodePairingMessage,
  Direction,
  frame,
  FrameReader,
  hex,
  keyMessage,
  nextPairingStep,
  PAIRING_PORT,
  pairingRequest,
  pairingSecret,
  pairingSecretMessage,
  REMOTE_PORT,
  RemoteSession,
  rsaPublicKey,
  sha256,
  type KeyCode,
  type RsaPublicKey,
} from '@bedside/tv';
import { BedsideNative, type DiscoveredTv } from '../../modules/bedside-native';
import { addTvSocketListener, tvSocket } from '../../modules/tv-socket';
import { tvError } from './errors';
import { loadTvs, saveTvs, type Tv } from './storage';
import { createStore } from './store';

export type TvStatus = 'idle' | 'connecting' | 'connected' | 'offline';

export interface TvPairing {
  host: string;
  /** From discovery, or the name the TV gives in its first answer. */
  name: string;
  bt?: string;
  /** connecting → code (the TV shows it) → checking → paired. */
  step: 'connecting' | 'code' | 'checking' | 'paired';
  error: string | null;
  /** Set once paired. */
  tv?: Tv;
}

export interface TvState {
  tvs: Tv[];
  /** The TV the remote screen controls. */
  active: Tv | null;
  status: TvStatus;
  error: string | null;
  /** From remote_start: false while the TV is in standby; null until it says. */
  on: boolean | null;
  volume: { level: number; max: number; muted: boolean } | null;
  pairing: TvPairing | null;
}

const BACKOFF = [1000, 2000, 5000, 10000];
/** The TV pings every 5 s: this long without a byte, the connection is dead. */
const SILENT_MS = 16000;

const store = createStore<TvState>({ tvs: [], active: null, status: 'idle', error: null, on: null, volume: null, pairing: null });
const patch = (p: Partial<TvState>) => store.set({ ...store.get(), ...p });
const patchPairing = (p: Partial<TvPairing>) => {
  const cur = store.get().pairing;
  if (cur) patch({ pairing: { ...cur, ...p } });
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Each connection gets a fresh id, so events from an old one are ignored.
let seq = 0;
let pairId = '';
let remoteId = '';

let clientKey: RsaPublicKey | null = null;
let tvCert: Uint8Array | null = null;
let pairReader = new FrameReader();
let remoteReader = new FrameReader();
let session = new RemoteSession();
let lastRx = 0;
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | null = null;

let loaded: Promise<void> | null = null;
function load(): Promise<void> {
  loaded ??= loadTvs().then((tvs) => patch({ tvs }));
  return loaded;
}

async function setTvs(tvs: Tv[]) {
  patch({ tvs });
  await saveTvs(tvs);
}

let listening = false;
/** Socket events, the background and the watchdog, set up on first use. Throws without the native socket. */
function listen() {
  if (listening) return;
  addTvSocketListener('onOpen', ({ id, certificate }) => {
    if (id === pairId) {
      tvCert = certificate;
      send(pairId, pairingRequest(Constants.deviceName ?? 'Bedside'));
    } else if (id === remoteId) lastRx = Date.now();
  });
  addTvSocketListener('onData', ({ id, data }) => {
    try {
      if (id === pairId) pairReader.push(data).forEach(onPairMessage);
      else if (id === remoteId) {
        lastRx = Date.now();
        remoteReader.push(data).forEach(onRemoteMessage);
      }
    } catch {
      // A malformed message: the TV resends or the watchdog reconnects.
    }
  });
  addTvSocketListener('onClose', ({ id, reason }) => {
    if (id === pairId) {
      pairId = '';
      const p = store.get().pairing;
      if (p && p.step !== 'paired' && !p.error) patchPairing({ error: tvError(reason) });
    } else if (id === remoteId) {
      remoteId = '';
      lost(reason);
    }
  });
  // Phones suspend us in the background: close cleanly, reconnect on return.
  AppState.addEventListener('change', (s) => {
    if (s === 'background') {
      clearRetry();
      closeRemote();
    } else if (s === 'active' && store.get().active && !remoteId) {
      attempt = 0;
      connect();
    }
  });
  setInterval(() => {
    if (remoteId && Date.now() - lastRx > SILENT_MS) {
      closeRemote();
      lost('timed out');
    }
  }, 2000);
  listening = true;
}

function send(id: string, msg: Uint8Array) {
  if (id) tvSocket.send(id, frame(msg));
}

// Pairing

/** Opens the pairing connection; the TV then shows a code. */
export async function startPairing(host: string, name = '', bt?: string): Promise<void> {
  if (pairId) tvSocket.close(pairId);
  pairId = '';
  patch({ pairing: { host: host.trim(), name, bt, step: 'connecting', error: null } });
  try {
    listen();
    clientKey = rsaPublicKey(await clientCertificate(tvSocket));
    tvCert = null;
    pairReader = new FrameReader();
    pairId = `pair${++seq}`;
    tvSocket.connect(pairId, host.trim(), PAIRING_PORT, '');
  } catch (e) {
    patchPairing({ error: tvError(message(e)) });
  }
}

function onPairMessage(data: Uint8Array) {
  const msg = decodePairingMessage(data);
  if (msg.type === 'request_ack' && msg.serverName && !store.get().pairing?.name) patchPairing({ name: msg.serverName });
  const next = nextPairingStep(msg);
  if (next instanceof Uint8Array) send(pairId, next);
  else if (next === 'enter_code') patchPairing({ step: 'code' });
  else if (next === 'paired') void finishPairing();
  else patchPairing({ error: next.error === 'wrong code' ? "That code didn't work. Start again for a new one." : "The TV couldn't pair. Start again." });
}

/** Sends the code typed from the TV. False when it can't be the TV's code (a typo): nothing is sent. */
export function submitCode(code: string): boolean {
  const p = store.get().pairing;
  if (!p || p.step !== 'code' || !clientKey || !tvCert) return false;
  const secret = pairingSecret(clientKey, rsaPublicKey(tvCert), code);
  if (!secret) return false;
  patchPairing({ step: 'checking', error: null });
  send(pairId, pairingSecretMessage(secret));
  return true;
}

async function finishPairing() {
  const p = store.get().pairing;
  if (!p || !tvCert) return;
  const tv: Tv = { name: p.name || p.host, host: p.host, fp: hex(sha256(tvCert)), bt: p.bt };
  patchPairing({ step: 'paired', tv });
  const id = pairId;
  pairId = '';
  tvSocket.close(id);
  await load();
  await setTvs([...store.get().tvs.filter((x) => x.fp !== tv.fp && x.host !== tv.host), tv]);
}

export function cancelPairing() {
  if (pairId) tvSocket.close(pairId);
  pairId = '';
  patch({ pairing: null });
}

// Remote

function clearRetry() {
  if (retry) clearTimeout(retry);
  retry = null;
}

function closeRemote() {
  const id = remoteId;
  remoteId = '';
  if (id) tvSocket.close(id);
}

function connect() {
  const tv = store.get().active;
  clearRetry();
  closeRemote();
  if (!tv) return;
  session = new RemoteSession();
  remoteReader = new FrameReader();
  lastRx = Date.now();
  remoteId = `remote${++seq}`;
  try {
    tvSocket.connect(remoteId, tv.host, REMOTE_PORT, tv.fp);
  } catch (e) {
    remoteId = '';
    patch({ status: 'offline', error: tvError(message(e)) });
  }
}

/** Dropped or silent: show offline and retry with backoff, while the remote screen shows. */
function lost(reason: string) {
  if (!store.get().active || AppState.currentState !== 'active') return;
  patch({ status: 'offline', error: tvError(reason) });
  clearRetry();
  retry = setTimeout(connect, BACKOFF[Math.min(attempt, BACKOFF.length - 1)]);
  attempt += 1;
}

function onRemoteMessage(data: Uint8Array) {
  const { message: msg, reply } = session.receive(data);
  if (reply) send(remoteId, reply);
  if (msg.type === 'configure' || msg.type === 'set_active') {
    attempt = 0;
    if (store.get().status !== 'connected') patch({ status: 'connected', error: null });
  } else if (msg.type === 'start') patch({ on: msg.started });
  else if (msg.type === 'volume') patch({ volume: { level: msg.level, max: msg.max, muted: msg.muted } });
}

/** Connects to a saved TV; the remote screen calls it on open. */
export function openTv(tv: Tv) {
  patch({ active: tv, status: 'connecting', error: null, on: null, volume: null });
  attempt = 0;
  try {
    listen();
  } catch (e) {
    patch({ status: 'offline', error: tvError(message(e)) });
    return;
  }
  connect();
}

/** Disconnects; the remote screen calls it on close. */
export function closeTv() {
  clearRetry();
  closeRemote();
  patch({ active: null, status: 'idle', error: null, on: null, volume: null });
}

export function reconnectTv() {
  attempt = 0;
  patch({ status: 'connecting', error: null });
  connect();
}

/** A tap (SHORT), or START_LONG / END_LONG around a hold. Dropped while not connected. */
export function sendKey(key: KeyCode, direction: number = Direction.SHORT) {
  if (store.get().status === 'connected') send(remoteId, keyMessage(key, direction));
}

export function openApp(link: string) {
  if (store.get().status === 'connected') send(remoteId, appLinkMessage(link));
}

export async function forgetTv(fp: string) {
  if (store.get().active?.fp === fp) closeTv();
  await load();
  await setTvs(store.get().tvs.filter((x) => x.fp !== fp));
}

// Hooks

export function useTv(): TvState {
  useEffect(() => {
    load();
  }, []);
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/**
 * TVs found on the Wi-Fi while `enabled` (discovery itself is started by the
 * Computers sheet). A saved TV seen at a new address (DHCP) is updated.
 */
export function useFoundTvs(enabled: boolean): DiscoveredTv[] {
  const [found, setFound] = useState<Record<string, DiscoveredTv>>({});
  useEffect(() => {
    if (!enabled) return;
    const subs = [
      BedsideNative.onTv((tv) => {
        setFound((m) => ({ ...m, [tv.name]: tv }));
        const { tvs } = store.get();
        if (tv.bt && tvs.some((x) => x.bt === tv.bt && x.host !== tv.host)) {
          setTvs(tvs.map((x) => (x.bt === tv.bt ? { ...x, host: tv.host } : x)));
        }
      }),
      BedsideNative.onTvLost(({ name }) =>
        setFound((m) => {
          const next = { ...m };
          delete next[name];
          return next;
        }),
      ),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      setFound({});
    };
  }, [enabled]);
  return Object.values(found);
}
