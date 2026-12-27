// Pairing service (TCP 6467, TLS with the phone's client certificate).
// Messages are polo OuterMessage (polo.proto, proto2), each sent with a varint
// length prefix. The phone leads:
//   phone → PairingRequest          TV → PairingRequestAck
//   phone → Options                 TV → Options
//   phone → Configuration           TV → ConfigurationAck   (the TV shows a 6-character code)
//   phone → Secret (from the code)  TV → SecretAck          (paired)
// Field numbers follow polo.proto from Google's google-tv-pairing-protocol
// (Apache-2.0), as used by androidtvremote2.

import { decode, num, str, sub, Writer } from './protobuf.ts';
import { sha256 } from './sha256.ts';
import type { RsaPublicKey } from './cert.ts';

const PROTOCOL_VERSION = 2;
export const STATUS_OK = 200;
const ENCODING_HEXADECIMAL = 3;
const ROLE_INPUT = 1;
/** The code on the TV is six hex digits. */
const CODE_LENGTH = 6;

function outer(field: number, body: Writer): Uint8Array {
  return new Writer()
    .int(1, PROTOCOL_VERSION, true)
    .int(2, STATUS_OK, true)
    .bytesField(field, body)
    .finish();
}

const encoding = () => new Writer().int(1, ENCODING_HEXADECIMAL, true).int(2, CODE_LENGTH, true);

/** First message. `clientName` is what the TV shows as the device pairing. */
export function pairingRequest(clientName: string): Uint8Array {
  return outer(10, new Writer().bytesField(1, 'atvremote').string(2, clientName));
}

/** We take input (the user types the code), in hex, six symbols. */
export function pairingOptions(): Uint8Array {
  return outer(20, new Writer().bytesField(1, encoding()).int(3, ROLE_INPUT));
}

export function pairingConfiguration(): Uint8Array {
  return outer(30, new Writer().bytesField(1, encoding()).int(2, ROLE_INPUT, true));
}

export function pairingSecretMessage(secret: Uint8Array): Uint8Array {
  return outer(40, new Writer().bytesField(1, secret));
}

export type PairingMessage =
  | { type: 'request_ack'; serverName: string }
  | { type: 'options' }
  | { type: 'configuration_ack' }
  | { type: 'secret_ack' }
  /** Any status but 200, e.g. 402 for a wrong code. */
  | { type: 'error'; status: number }
  | { type: 'unknown' };

export function decodePairingMessage(data: Uint8Array): PairingMessage {
  const fields = decode(data);
  const status = num(fields, 2);
  if (status !== STATUS_OK) return { type: 'error', status };
  if (fields.has(11)) return { type: 'request_ack', serverName: str(sub(fields, 11)!, 1) };
  if (fields.has(20)) return { type: 'options' };
  if (fields.has(31)) return { type: 'configuration_ack' };
  if (fields.has(41)) return { type: 'secret_ack' };
  return { type: 'unknown' };
}

/**
 * What to send after a TV message: the next message, 'enter_code' once the
 * TV shows its code, 'paired' when done, or an error to show.
 */
export function nextPairingStep(
  msg: PairingMessage,
): Uint8Array | 'enter_code' | 'paired' | { error: string } {
  switch (msg.type) {
    case 'request_ack':
      return pairingOptions();
    case 'options':
      return pairingConfiguration();
    case 'configuration_ack':
      return 'enter_code';
    case 'secret_ack':
      return 'paired';
    case 'error':
      return { error: msg.status === 402 ? 'wrong code' : `pairing failed (${msg.status})` };
    default:
      return { error: 'unexpected message from the TV' };
  }
}

/**
 * The pairing secret: SHA-256 over the client modulus and exponent, the TV's
 * modulus and exponent, and the code's last four hex digits (two bytes). The
 * code's first two digits must equal the hash's first byte, which catches a
 * mistyped code before anything is sent. Null when the code is wrong.
 */
export function pairingSecret(client: RsaPublicKey, server: RsaPublicKey, code: string): Uint8Array | null {
  const clean = code.trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(clean)) return null;
  const tail = Uint8Array.of(parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16));
  const parts = [client.modulus, client.exponent, server.modulus, server.exponent, tail];
  const input = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    input.set(p, pos);
    pos += p.length;
  }
  const hash = sha256(input);
  return hash[0] === parseInt(clean.slice(0, 2), 16) ? hash : null;
}
