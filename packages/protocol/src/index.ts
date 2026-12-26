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
]);
export type Cap = z.infer<typeof Cap>;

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
  }),
  z.object({ t: z.literal('ping') }),
]);
export type ClientMsg = z.infer<typeof ClientMsg>;

// Agent -> phone.
export const HostMsg = z.discriminatedUnion('t', [
  z.object({ t: z.literal('welcome'), token: z.string(), host: z.string(), os: z.string(), v: z.number() }),
  z.object({ t: z.literal('state'), sessions: z.array(SessionState) }),
  z.object({ t: z.literal('error'), msg: z.string(), code: z.string().optional() }),
  z.object({ t: z.literal('pong') }),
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
