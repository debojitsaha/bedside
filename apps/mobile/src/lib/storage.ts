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

const COMPUTER = 'bedside.computer';
const THEME = 'bedside.theme';

export async function loadComputer(): Promise<Computer | null> {
  const raw = await SecureStore.getItemAsync(COMPUTER);
  return raw ? (JSON.parse(raw) as Computer) : null;
}

export async function saveComputer(c: Computer | null): Promise<void> {
  if (c) await SecureStore.setItemAsync(COMPUTER, JSON.stringify(c));
  else await SecureStore.deleteItemAsync(COMPUTER);
}

export async function loadTheme(): Promise<ThemePref> {
  const t = await SecureStore.getItemAsync(THEME);
  return t === 'light' || t === 'dark' ? t : 'system';
}

export async function saveTheme(t: ThemePref): Promise<void> {
  await SecureStore.setItemAsync(THEME, t);
}
