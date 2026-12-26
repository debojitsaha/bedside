import * as SecureStore from 'expo-secure-store';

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
}

export type ThemePref = 'system' | 'light' | 'dark';

const COMPUTERS = 'bedside.computers';
const ACTIVE = 'bedside.active';
const OLD_COMPUTER = 'bedside.computer';
const THEME = 'bedside.theme';

/** Every computer this phone has paired with. A computer is known by its certificate fingerprint. */
export async function loadComputers(): Promise<Computer[]> {
  const raw = await SecureStore.getItemAsync(COMPUTERS);
  if (raw) return JSON.parse(raw) as Computer[];
  // Builds before 0.1.1 kept a single computer.
  const old = await SecureStore.getItemAsync(OLD_COMPUTER);
  if (!old) return [];
  const list = [JSON.parse(old) as Computer];
  await saveComputers(list);
  await SecureStore.setItemAsync(ACTIVE, list[0].fp);
  await SecureStore.deleteItemAsync(OLD_COMPUTER);
  return list;
}

export async function saveComputers(list: Computer[]): Promise<void> {
  await SecureStore.setItemAsync(COMPUTERS, JSON.stringify(list));
}

/** Fingerprint of the computer the remote controls, or null when disconnected on purpose. */
export async function loadActive(): Promise<string | null> {
  return SecureStore.getItemAsync(ACTIVE);
}

export async function saveActive(fp: string | null): Promise<void> {
  if (fp) await SecureStore.setItemAsync(ACTIVE, fp);
  else await SecureStore.deleteItemAsync(ACTIVE);
}

export async function loadTheme(): Promise<ThemePref> {
  const t = await SecureStore.getItemAsync(THEME);
  return t === 'light' || t === 'dark' ? t : 'system';
}

export async function saveTheme(t: ThemePref): Promise<void> {
  await SecureStore.setItemAsync(THEME, t);
}
