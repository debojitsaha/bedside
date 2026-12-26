# bedside protocol v1

Phone ↔ agent: WebSocket over TLS (`wss://`) on TCP port **47900** (`BEDSIDE_PORT`). Every frame is a
JSON text message with a `t` field naming its type. Agents advertise over Bonjour as `_bedside._tcp`
with TXT keys `os`, `v` (protocol version), `ip`, `port` and `fp`.

This builds on the Remote Duo v1 protocol (same handshake, pairing and input frames) and adds media
frames. TypeScript schemas: `packages/protocol/src/index.ts`. Rust: `apps/agent/src/protocol.rs`.
Changes inside v1 are additive only.

## Trust

Each agent makes a self-signed certificate on first run. Phones pin its SHA-256 fingerprint (`fp`,
lowercase hex) from the pairing QR code and refuse any other certificate for that computer.

Pairing link (QR code): `bedside://pair?addr=<ip>:<port>&name=<computer>&pin=<6 digits>&fp=<sha256>`.

## Handshake

```json
{"t":"hello","name":"Debojit's iPhone","pin":"123456","v":1}   // first time
{"t":"hello","name":"Debojit's iPhone","token":"9f2c…","v":1}  // later
```

```json
{"t":"welcome","token":"9f2c…","host":"TUF-Debojit","os":"windows","v":1}
{"t":"error","msg":"pairing failed: wrong PIN"}
{"t":"error","msg":"Too many phones are connected…","code":"busy"}
```

Five wrong PINs lock pairing for a minute. Up to four phones can be connected at once. Phones ping
at least every 5 s (`{"t":"ping"}` → `{"t":"pong"}`); the agent drops a connection silent for 20 s.

## Media

Right after `welcome`, and on every change, the agent sends everything that is playing:

```json
{"t":"state","sessions":[
  {"id":"ext:412","source":"browser","app":"Netflix","title":"Dark","subtitle":"S1:E3",
   "artwork":"https://…","pos_ms":1834000,"dur_ms":3120000,"playing":true,"at":1798306553694,
   "caps":["play_pause","seek","skip_intro","next_episode","next","subtitles"]},
  {"id":"os:com.spotify.client","source":"os","app":"Spotify","title":"Song","subtitle":"Band",
   "artwork":"data:image/jpeg;base64,…","pos_ms":5000,"dur_ms":200000,"playing":false,"at":1798306550000,
   "caps":["play_pause","next","prev","seek"]}
]}
```

- `pos_ms` was true at `at` (epoch ms). While `playing`, phones extrapolate: `pos_ms + (now - at)`.
  State is not resent as the clock moves.
- `os:` sessions come from Windows SMTC or macOS Now Playing. `ext:` sessions come from the browser
  extension; when a tab is known to the extension, its OS copy is hidden.
- Playing sessions sort first.

Phone → agent:

```json
{"t":"media","session":"ext:412","action":"play_pause"}
{"t":"media","session":"ext:412","action":"seek_to","pos_ms":1900000}
{"t":"media","session":"ext:412","action":"seek_by","delta_ms":-10000}
{"t":"media","session":"ext:412","action":"skip_intro"}
```

Actions: `play`, `pause`, `play_pause`, `next`, `prev`, `seek_to`, `seek_by`, `skip_intro`,
`next_episode`, `toggle_subtitles`. An action the session's `caps` don't list is refused with
`{"t":"error","code":"media","msg":"…"}`. The agent turns `seek_by` into `seek_to` using its own
estimate of the position.

## Input (from Remote Duo v1)

| Message | Meaning |
|---|---|
| `{"t":"move","dx":3.5,"dy":-1.2}` | relative pointer move, points |
| `{"t":"click","b":"left","n":1}` | click; `b` = left/right/middle, `n` = count |
| `{"t":"button","b":"left","down":true}` | press/release (drag) |
| `{"t":"scroll","dx":0,"dy":24}` | scroll in points |
| `{"t":"text","s":"hello"}` | type text |
| `{"t":"key","k":"f","mods":[]}` | named key or single character |

Named keys: `return tab space backspace delete escape up down left right home end page_up
page_down volume_up volume_down mute play_pause next_track prev_track f1`–`f12`.
Modifiers: `cmd` (⌘ on macOS, Ctrl elsewhere), `ctrl`, `alt`, `shift`, `meta`.

## Browser extension bridge

Chrome starts `bedside-agent --native-host` (registered as Native Messaging host
`com.bedside.agent`). It connects to the agent on `127.0.0.1:47901` (`BEDSIDE_BRIDGE_PORT`), sends
`{"t":"hello","secret":"…"}` with the secret from the agent's config folder (readable only by this
user), then relays one JSON object per line:

- extension → agent: `{"t":"sessions","sessions":[SessionState…]}` (ids are tab ids)
- agent → extension: `{"t":"media","session":"<tab id>","action":"seek_to","pos_ms":123}`
