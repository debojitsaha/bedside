import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import type { TvSocketEvents, TvSocketNative } from '@bedside/tv';

// The native side passes bytes as base64 strings; this file turns them into
// Uint8Array so the API is exactly TvSocketNative from @bedside/tv.

type NativeEvents = {
  onOpen: (e: { id: string; certificate: string }) => void;
  onData: (e: { id: string; data: string }) => void;
  onClose: (e: { id: string; reason: string }) => void;
};

interface TvSocketModule {
  publicKey(): Promise<{ modulus: string; exponent: string }>;
  sign(data: string): Promise<string>;
  certificate(): Promise<string | null>;
  saveCertificate(der: string): Promise<void>;
  connect(id: string, host: string, port: number, fingerprint: string): void;
  send(id: string, data: string): void;
  close(id: string): void;
  addListener<K extends keyof NativeEvents>(event: K, listener: NativeEvents[K]): EventSubscription;
}

export interface TvSocketApi extends TvSocketNative {
  /**
   * Events for every connection, told apart by id. close(id) sends no onClose;
   * the TV closing or an error does.
   */
  addListener<K extends keyof TvSocketEvents>(event: K, listener: TvSocketEvents[K]): EventSubscription;
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

/** Big-endian bytes without the leading zero that Java and DER put before a high bit. */
function unsigned(integer: Uint8Array): Uint8Array {
  let i = 0;
  while (i < integer.length - 1 && integer[i] === 0) i++;
  return integer.slice(i);
}

function wrap(native: TvSocketModule): TvSocketApi {
  return {
    async publicKey() {
      const key = await native.publicKey();
      return { modulus: unsigned(fromBase64(key.modulus)), exponent: unsigned(fromBase64(key.exponent)) };
    },
    async sign(data) {
      return fromBase64(await native.sign(toBase64(data)));
    },
    async certificate() {
      const der = await native.certificate();
      return der ? fromBase64(der) : null;
    },
    saveCertificate: (der) => native.saveCertificate(toBase64(der)),
    connect: (id, host, port, fingerprint) => native.connect(id, host, port, fingerprint),
    send: (id, data) => native.send(id, toBase64(data)),
    close: (id) => native.close(id),
    addListener(event, listener) {
      switch (event) {
        case 'onOpen': {
          const onOpen = listener as TvSocketEvents['onOpen'];
          return native.addListener('onOpen', (e) => onOpen({ id: e.id, certificate: fromBase64(e.certificate) }));
        }
        case 'onData': {
          const onData = listener as TvSocketEvents['onData'];
          return native.addListener('onData', (e) => onData({ id: e.id, data: fromBase64(e.data) }));
        }
        default:
          return native.addListener('onClose', listener as TvSocketEvents['onClose']);
      }
    },
  };
}

const native = requireOptionalNativeModule<TvSocketModule>('TvSocket');

/** Null on platforms without the native side (web). */
export const TvSocket: TvSocketApi | null = native ? wrap(native) : null;

function missing(): never {
  throw new Error('not built yet');
}

/** The socket the app uses; every call throws where there's no native side. */
export const tvSocket: TvSocketNative = TvSocket ?? {
  publicKey: missing,
  sign: missing,
  certificate: missing,
  saveCertificate: missing,
  connect: missing,
  send: missing,
  close: missing,
};

export function addTvSocketListener<K extends keyof TvSocketEvents>(event: K, listener: TvSocketEvents[K]): { remove(): void } {
  if (!TvSocket) return missing();
  return TvSocket.addListener(event, listener);
}
