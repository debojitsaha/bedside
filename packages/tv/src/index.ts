// Android TV / Google TV remote protocol v2, for the phone to talk to the TV
// directly. See docs/TV.md.

export { frame, FrameReader } from './protobuf.ts';
export { sha256, hex } from './sha256.ts';
export { rsaPublicKey, selfSignedCertificate, type RsaPublicKey } from './cert.ts';
export {
  pairingRequest,
  pairingOptions,
  pairingConfiguration,
  pairingSecretMessage,
  pairingSecret,
  decodePairingMessage,
  nextPairingStep,
  type PairingMessage,
} from './pairing.ts';
export {
  APPS,
  BEDSIDE_FEATURES,
  Direction,
  Feature,
  Key,
  RemoteSession,
  appLinkMessage,
  decodeRemoteMessage,
  digitKey,
  keyMessage,
  type KeyCode,
  type RemoteMessage,
} from './remote.ts';
export {
  PAIRING_PORT,
  REMOTE_PORT,
  SERVICE_TYPE,
  clientCertificate,
  type TvSocketEvents,
  type TvSocketNative,
} from './transport.ts';
