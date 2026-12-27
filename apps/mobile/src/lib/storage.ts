// Everything the app remembers, in the keychain / keystore. The web build
// (used only for screenshots) keeps it in localStorage instead.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface Computer {
  /** host:port */
  addr: string;
  name: string;
  /** SHA-256 of the agent's certificate. */
  fp: string;
  /** Set after the first successful pairing. */
  token?: string;
  /** Only until pairing succeeds. */
  pin?: string;
  /** From welcome: "macos", "windows", ... */
  os?: string;
  /** From welcome, for Wake-on-LAN. */
  macs?: string[];
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } else if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}

const COMPUTERS = 'bedside.computers';
const ACTIVE = 'bedside.active';
const OLD_COMPUTER = 'bedside.computer';
const APPEARANCE = 'bedside.appearance';
const SETTINGS = 'bedside.settings';

/** Every computer this phone has paired with. A computer is known by its certificate fingerprint. */
export async function loadComputers(): Promise<Computer[]> {
  const raw = await getItem(COMPUTERS);
  if (raw) return JSON.parse(raw) as Computer[];
  // Builds before 0.1.1 kept a single computer.
  const old = await getItem(OLD_COMPUTER);
  if (!old) return [];
  const list = [JSON.parse(old) as Computer];
  await saveComputers(list);
  await setItem(ACTIVE, list[0].fp);
  await setItem(OLD_COMPUTER, null);
  return list;
}

export async function saveComputers(list: Computer[]): Promise<void> {
  await setItem(COMPUTERS, JSON.stringify(list));
}

/** Fingerprint of the computer the remote controls, or null when disconnected on purpose. */
export async function loadActive(): Promise<string | null> {
  return getItem(ACTIVE);
}

export async function saveActive(fp: string | null): Promise<void> {
  await setItem(ACTIVE, fp);
}

/** A small JSON object stored under one key; unknown or broken values fall back to {}. */
async function loadObject(key: string): Promise<Record<string, unknown>> {
  try {
    const raw = await getItem(key);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export const loadAppearance = () => loadObject(APPEARANCE);
export const saveAppearance = (v: object) => setItem(APPEARANCE, JSON.stringify(v));
export const loadSettings = () => loadObject(SETTINGS);
export const saveSettings = (v: object) => setItem(SETTINGS, JSON.stringify(v));

const TVS = 'bedside.tvs';

/** A paired Android TV / Google TV. Known by its certificate fingerprint. */
export interface Tv {
  name: string;
  /** IP address; the ports are fixed (6466 remote, 6467 pairing). */
  host: string;
  /** SHA-256 hex of the TV's certificate, pinned at pairing. */
  fp: string;
  /** TXT `bt` from discovery: finds the TV again after its address changes. */
  bt?: string;
}

export async function loadTvs(): Promise<Tv[]> {
  try {
    const raw = await getItem(TVS);
    return raw ? (JSON.parse(raw) as Tv[]) : [];
  } catch {
    return [];
  }
}

export const saveTvs = (list: Tv[]) => setItem(TVS, JSON.stringify(list));

const LAST_PLAYING = 'bedside.lastPlaying';

/** The last thing seen playing, for the home-screen widgets. */
export interface LastPlaying {
  title: string;
  subtitle?: string;
}

export async function loadLastPlaying(): Promise<LastPlaying | null> {
  const v = await loadObject(LAST_PLAYING);
  return typeof v.title === 'string' ? { title: v.title, subtitle: typeof v.subtitle === 'string' ? v.subtitle : undefined } : null;
}

export const saveLastPlaying = (v: LastPlaying) => setItem(LAST_PLAYING, JSON.stringify(v));
