// Placeholder until the native TLS socket lands (see docs/TV.md): the same two
// exports, each throwing, so the app builds and TV features report the gap.
import type { TvSocketEvents, TvSocketNative } from '@bedside/tv';

function missing(): never {
  throw new Error('not built yet');
}

export const tvSocket: TvSocketNative = {
  publicKey: missing,
  sign: missing,
  certificate: missing,
  saveCertificate: missing,
  connect: missing,
  send: missing,
  close: missing,
};

export function addTvSocketListener<K extends keyof TvSocketEvents>(_event: K, _listener: TvSocketEvents[K]): { remove(): void } {
  return missing();
}
