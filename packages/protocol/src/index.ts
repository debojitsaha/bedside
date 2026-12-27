// bedside wire protocol v1. Mirrors apps/agent/src/protocol.rs and
// apps/agent/src/media/mod.rs; see docs/PROTOCOL.md. JSON text frames over
// WSS, tagged by `t`. Changes must be additive within a version.
import { z } from 'zod';

export const PROTOCOL_VERSION = 1;

export const Cap = z.enum([
  'play_pause',
  'next',
  'prev',
  'seek',
  'skip_intro',
  'next_episode',
  'subtitles',
  'fullscreen',
  // Phase 3, per site (sent by the extension when the player supports it).
  'speed',
  'audio',
  'up_next',
]);
export type Cap = z.infer<typeof Cap>;

export const Track = z.object({ id: z.string(), label: z.string(), active: z.boolean() });
export type Track = z.infer<typeof Track>;

export const UpNextItem = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  artwork: z.string().optional(),
});
export type UpNextItem = z.infer<typeof UpNextItem>;

export const SessionState = z.object({
  /** `os:<app id>` or `ext:<tab id>`. */
  id: z.string(),
  source: z.enum(['os', 'browser']),
  app: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  /** `data:` or `https:` URL. */
  artwork: z.string().optional(),
  pos_ms: z.number(),
  /** 0 when unknown. */
  dur_ms: z.number(),
  playing: z.boolean(),
  /** Epoch ms at which pos_ms was true. */
  at: z.number(),
  /** Unknown caps from newer agents are kept as plain strings. */
  caps: z.array(z.string()),
  /** Site id for the badge and search: netflix, youtube, prime, hotstar, ... */
  site: z.string().optional(),
  /** Whether subtitles are showing (cap `subtitles`), so the phone can show the toggle state. */
  subtitles: z.boolean().optional(),
  /** Whether the player is fullscreen (browser sessions), so the phone can show the toggle state. */
  fullscreen: z.boolean().optional(),
  /** Playback rate, 1 = normal (cap `speed`). */
  speed: z.number().optional(),
  /** Audio languages (cap `audio`). */
  audio_tracks: z.array(Track).optional(),
  /** What plays next on this site (cap `up_next`). */
  up_next: z.array(UpNextItem).optional(),
});
export type SessionState = z.infer<typeof SessionState>;

export const MediaAction = z.enum([
  'play',
  'pause',
  'play_pause',
  'next',
  'prev',
  'seek_to',
  'seek_by',
  'skip_intro',
  'next_episode',
  'toggle_subtitles',
  'fullscreen',
  /** value: number, e.g. 1.25 */
  'set_speed',
  /** value: Track.id */
  'set_audio',
  /** value: UpNextItem.id */
  'play_item',
]);
export type MediaAction = z.infer<typeof MediaAction>;

export const MouseButton = z.enum(['left', 'right', 'middle']);

// Phone -> agent.
export const ClientMsg = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('hello'),
    name: z.string(),
    pin: z.string().optional(),
    token: z.string().optional(),
    v: z.number().optional(),
  }),
  z.object({ t: z.literal('move'), dx: z.number(), dy: z.number() }),
  z.object({ t: z.literal('click'), b: MouseButton.optional(), n: z.number().optional() }),
  z.object({ t: z.literal('button'), b: MouseButton.optional(), down: z.boolean() }),
  z.object({ t: z.literal('scroll'), dx: z.number(), dy: z.number() }),
  z.object({ t: z.literal('text'), s: z.string() }),
  z.object({ t: z.literal('key'), k: z.string(), mods: z.array(z.string()).optional() }),
  z.object({
    t: z.literal('media'),
    session: z.string(),
    action: MediaAction,
    pos_ms: z.number().optional(),
    delta_ms: z.number().optional(),
    /** Argument for set_speed (number), set_audio and play_item (string id). */
    value: z.union([z.number(), z.string()]).optional(),
  }),
  z.object({ t: z.literal('ping') }),
  /** Phase 2: system volume. `set` takes level 0..100. */
  z.object({ t: z.literal('volume'), action: z.enum(['up', 'down', 'mute', 'set']), level: z.number().optional() }),
  /** Phase 2: sleep timer, run on the computer so it keeps going when the phone locks. */
  z.object({
    t: z.literal('sleep'),
    /** Minutes from now; omit with end_of_episode or cancel. */
    minutes: z.number().optional(),
    /** Stop when the given session's episode ends. */
    end_of_episode: z.boolean().optional(),
    session: z.string().optional(),
    cancel: z.boolean().optional(),
  }),
  /** Phase 3: open a site's search (or home page when query is empty) in the default browser. */
  z.object({ t: z.literal('open'), site: z.enum(['netflix', 'youtube', 'prime', 'hotstar']), query: z.string().optional() }),
]);
export type ClientMsg = z.infer<typeof ClientMsg>;

// Agent -> phone.
export const HostMsg = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('welcome'),
    token: z.string(),
    host: z.string(),
    os: z.string(),
    v: z.number(),
    /** MAC addresses for Wake-on-LAN, "aa:bb:cc:dd:ee:ff". */
    macs: z.array(z.string()).optional(),
    /** Optional agent features: volume, sleep, open, trackpad. */
    features: z.array(z.string()).optional(),
  }),
  z.object({ t: z.literal('state'), sessions: z.array(SessionState) }),
  z.object({ t: z.literal('error'), msg: z.string(), code: z.string().optional() }),
  z.object({ t: z.literal('pong') }),
  /** System volume, sent on connect and after every change. */
  z.object({ t: z.literal('volume'), level: z.number(), muted: z.boolean() }),
  /** Sleep timer state; ends_at null = no timer. */
  z.object({
    t: z.literal('sleep'),
    ends_at: z.number().nullable(),
    end_of_episode: z.boolean().optional(),
  }),
  /** Whether the browser extension is connected to the agent. */
  z.object({ t: z.literal('extension'), connected: z.boolean(), browser: z.string().optional() }),
]);
export type HostMsg = z.infer<typeof HostMsg>;

// Extension <-> agent bridge (over Native Messaging).
export const ExtensionToAgent = z.object({
  t: z.literal('sessions'),
  sessions: z.array(SessionState),
  /** The browser's brand, e.g. "Google Chrome", so the agent can bring it to the front. */
  browser: z.string().optional(),
});
export type ExtensionToAgent = z.infer<typeof ExtensionToAgent>;

export const AgentToExtension = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('media'),
    /** Tab id, without the `ext:` prefix. */
    session: z.string(),
    action: MediaAction,
    pos_ms: z.number().nullable().optional(),
    value: z.union([z.number(), z.string()]).nullable().optional(),
  }),
  /** Make this tab the active one in a focused window (before a fullscreen key press). */
  z.object({ t: z.literal('focus'), session: z.string() }),
]);
export type AgentToExtension = z.infer<typeof AgentToExtension>;

/** Pairing link shown as a QR code by the agent. */
export interface PairingLink {
  addr: string;
  name: string;
  pin: string;
  /** SHA-256 of the agent's certificate, lowercase hex. */
  fp: string;
}

/**
 * Code both sides show so a person can confirm the certificate: the first 16
 * hex digits (64 bits) of fp, "7F3A-91C2-DEAD-BEEF". 64 bits keeps a forged
 * certificate with the same code out of reach.
 */
export function matchCode(fp: string): string {
  const h = fp.replace(/[^0-9a-f]/gi, '').slice(0, 16).toUpperCase();
  return h.length === 16 ? (h.match(/.{4}/g) ?? []).join('-') : '';
}

export function parsePairingLink(url: string): PairingLink | null {
  const m = /^bedside:\/\/pair\?(.*)$/.exec(url.trim());
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const addr = q.get('addr');
  const pin = q.get('pin');
  const fp = q.get('fp');
  if (!addr || !pin || !fp || !/^[0-9a-f]{64}$/.test(fp)) return null;
  return { addr, pin, fp, name: q.get('name') ?? addr };
}

/** Where playback is now, extrapolated from pos_ms at `at`. */
export function positionNow(s: SessionState, now = Date.now()): number {
  const pos = s.playing ? s.pos_ms + Math.max(0, now - s.at) : s.pos_ms;
  return s.dur_ms > 0 ? Math.min(Math.max(pos, 0), s.dur_ms) : Math.max(pos, 0);
}

export function hasCap(s: SessionState, cap: Cap): boolean {
  return s.caps.includes(cap);
}
