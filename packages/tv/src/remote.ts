// Remote service (TCP 6466, TLS with the paired client certificate).
// Messages are RemoteMessage (remotemessage.proto, proto3), each sent with a
// varint length prefix. The TV leads:
//   TV → remote_configure      phone → remote_configure (the features we use)
//   TV → remote_set_active     phone → remote_set_active
//   TV → remote_start, remote_set_volume_level, … then ping requests every 5 s,
//   which need a ping response or the TV drops the connection.
// After that the phone sends key presses and app links whenever it likes.
// Field numbers follow remotemessage.proto from androidtvremote2 (Apache-2.0).

import { decode, num, str, sub, Writer, type Fields } from './protobuf.ts';

/** Feature bits both sides announce in remote_configure / remote_set_active. */
export const Feature = {
  PING: 1 << 0,
  KEY: 1 << 1,
  IME: 1 << 2,
  VOICE: 1 << 3,
  POWER: 1 << 5,
  VOLUME: 1 << 6,
  APP_LINK: 1 << 9,
} as const;

/** What Bedside asks for. IME is left out: some TVs then show "use keyboard on mobile device". */
export const BEDSIDE_FEATURES =
  Feature.PING | Feature.KEY | Feature.POWER | Feature.VOLUME | Feature.APP_LINK;

/** Android KeyEvent codes, the same numbers RemoteKeyCode uses. */
export const Key = {
  HOME: 3,
  BACK: 4,
  NUM_0: 7,
  NUM_1: 8,
  NUM_2: 9,
  NUM_3: 10,
  NUM_4: 11,
  NUM_5: 12,
  NUM_6: 13,
  NUM_7: 14,
  NUM_8: 15,
  NUM_9: 16,
  DPAD_UP: 19,
  DPAD_DOWN: 20,
  DPAD_LEFT: 21,
  DPAD_RIGHT: 22,
  DPAD_CENTER: 23,
  VOLUME_UP: 24,
  VOLUME_DOWN: 25,
  POWER: 26,
  MENU: 82,
  PLAY_PAUSE: 85,
  STOP: 86,
  NEXT: 87,
  PREVIOUS: 88,
  REWIND: 89,
  FAST_FORWARD: 90,
  MUTE: 164,
  INFO: 165,
  CHANNEL_UP: 166,
  CHANNEL_DOWN: 167,
  GUIDE: 172,
  SETTINGS: 176,
  TV_INPUT: 178,
} as const;

export type KeyCode = (typeof Key)[keyof typeof Key];

/** SHORT is a tap; START_LONG / END_LONG bracket a hold (e.g. a held D-pad). */
export const Direction = { START_LONG: 1, END_LONG: 2, SHORT: 3 } as const;

/** Number keys for a digit 0-9, for typing a channel number. */
export function digitKey(digit: number): KeyCode {
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) throw new Error('digit must be 0-9');
  return (Key.NUM_0 + digit) as KeyCode;
}

/**
 * Apps opened by link: the TV starts whichever app handles the URL. Links
 * marked `checked` are known to work on Android TV (androidtvremote2, Home
 * Assistant docs); the rest need a test on a real TV or box.
 */
export const APPS = {
  netflix: { name: 'Netflix', link: 'netflix://', checked: true },
  youtube: { name: 'YouTube', link: 'https://www.youtube.com', checked: true },
  primeVideo: { name: 'Prime Video', link: 'https://app.primevideo.com', checked: true },
  jioHotstar: { name: 'JioHotstar', link: 'https://www.hotstar.com', checked: false },
  airtelXstream: { name: 'Airtel Xstream Play', link: 'https://www.airtelxstream.in', checked: false },
} as const;

function remote(field: number, body: Writer): Uint8Array {
  return new Writer().bytesField(field, body).finish();
}

export function keyMessage(key: KeyCode, direction: number = Direction.SHORT): Uint8Array {
  return remote(10, new Writer().int(1, key).int(2, direction));
}

export function appLinkMessage(link: string): Uint8Array {
  return remote(90, new Writer().string(1, link));
}

export function configureMessage(features: number): Uint8Array {
  const deviceInfo = new Writer()
    .int(3, 1)
    .string(4, '1')
    .string(5, 'atvremote')
    .string(6, '1.0.0');
  return remote(1, new Writer().int(1, features).bytesField(2, deviceInfo));
}

export function setActiveMessage(features: number): Uint8Array {
  return remote(2, new Writer().int(1, features));
}

export function pingResponse(val1: number): Uint8Array {
  return remote(9, new Writer().int(1, val1));
}

export type RemoteMessage =
  | { type: 'configure'; features: number; model: string; vendor: string; appVersion: string }
  | { type: 'set_active' }
  | { type: 'ping'; val1: number }
  /** started: the TV is on (false: in standby). */
  | { type: 'start'; started: boolean }
  | { type: 'volume'; level: number; max: number; muted: boolean }
  /** The app in front, when the TV reports it (needs the IME feature). */
  | { type: 'app'; packageName: string }
  | { type: 'error' }
  | { type: 'unknown'; field: number };

export function decodeRemoteMessage(data: Uint8Array): RemoteMessage {
  const fields = decode(data);
  const field = fields.keys().next().value ?? 0;
  const body: Fields = sub(fields, field) ?? new Map();
  switch (field) {
    case 1: {
      const info = sub(body, 2) ?? new Map();
      return {
        type: 'configure',
        features: num(body, 1),
        model: str(info, 1),
        vendor: str(info, 2),
        appVersion: str(info, 6),
      };
    }
    case 2:
      return { type: 'set_active' };
    case 3:
      return { type: 'error' };
    case 8:
      return { type: 'ping', val1: num(body, 1) };
    case 20:
      return { type: 'app', packageName: str(sub(body, 1) ?? new Map(), 12) };
    case 40:
      return { type: 'start', started: num(body, 1) !== 0 };
    case 50:
      return { type: 'volume', level: num(body, 7), max: num(body, 6), muted: num(body, 8) !== 0 };
    default:
      return { type: 'unknown', field };
  }
}

/**
 * One connection's side of the handshake: decodes each TV message and gives
 * the reply the protocol requires. Only features the TV announced in its
 * configure stay switched on.
 */
export class RemoteSession {
  features: number;

  constructor(wanted: number = BEDSIDE_FEATURES) {
    this.features = wanted;
  }

  receive(data: Uint8Array): { message: RemoteMessage; reply: Uint8Array | null } {
    const message = decodeRemoteMessage(data);
    let reply: Uint8Array | null = null;
    if (message.type === 'configure') {
      this.features &= message.features;
      reply = configureMessage(this.features);
    } else if (message.type === 'set_active') {
      reply = setActiveMessage(this.features);
    } else if (message.type === 'ping') {
      reply = pingResponse(message.val1);
    }
    return { message, reply };
  }
}
