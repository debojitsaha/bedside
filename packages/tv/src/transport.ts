// What the native side has to provide, and the one piece of glue on top of it:
// the phone's client certificate. See docs/TV.md for the iOS and Android plan.

import { selfSignedCertificate, type RsaPublicKey } from './cert.ts';
import { sha256 } from './sha256.ts';

export const PAIRING_PORT = 6467;
export const REMOTE_PORT = 6466;
/** mDNS / Bonjour service type Android TV and Google TV devices advertise. */
export const SERVICE_TYPE = '_androidtvremote2._tcp';

/** A native TLS socket module (planned: apps/mobile/modules/tv-socket). */
export interface TvSocketNative {
  /** The phone's RSA-2048 public key, made on first call; the private key never leaves the Keychain / Keystore. */
  publicKey(): Promise<RsaPublicKey>;
  /** RSA PKCS#1 v1.5 signature with SHA-256, made with that private key. */
  sign(data: Uint8Array): Promise<Uint8Array>;
  /** The saved client certificate (DER), or null before the first one is saved. */
  certificate(): Promise<Uint8Array | null>;
  saveCertificate(der: Uint8Array): Promise<void>;
  /**
   * TLS to host:port presenting the client certificate. `fingerprint` is the
   * SHA-256 hex of the TV's certificate to pin; '' accepts any (first pairing).
   * onOpen reports the TV's certificate so the app can pin it and hash it.
   */
  connect(id: string, host: string, port: number, fingerprint: string): void;
  send(id: string, data: Uint8Array): void;
  close(id: string): void;
}

export type TvSocketEvents = {
  onOpen: (e: { id: string; certificate: Uint8Array }) => void;
  onData: (e: { id: string; data: Uint8Array }) => void;
  onClose: (e: { id: string; reason: string }) => void;
};

/** The client certificate, built and saved the first time. */
export async function clientCertificate(
  native: Pick<TvSocketNative, 'publicKey' | 'sign' | 'certificate' | 'saveCertificate'>,
): Promise<Uint8Array> {
  const saved = await native.certificate();
  if (saved) return saved;
  const key = await native.publicKey();
  const now = new Date();
  const der = await selfSignedCertificate({
    ...key,
    commonName: 'atvremote',
    // Unique per key without a random number source: derived from the modulus.
    serial: sha256(key.modulus).slice(0, 8),
    notBefore: now,
    notAfter: new Date(now.getTime() + 10 * 365 * 24 * 3600 * 1000),
    sign: (tbs) => native.sign(tbs),
  });
  await native.saveCertificate(der);
  return der;
}
