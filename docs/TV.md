# TVs

Bedside will control smart TVs straight from the phone over Wi-Fi. The laptop isn't involved: the
agent can be off. This page covers Android TV and Google TV first (Sony, TCL, Mi, OnePlus, Hisense,
most set-top boxes, and the Airtel Xstream Box), then the plan for LG and Samsung. Issues #8 and #9.

What exists today: the protocol in `packages/tv` (TypeScript, tested), discovery of TVs, the
pairing and remote screens (`src/lib/tv.ts`, `src/screens/TvPair.tsx`, `src/screens/TvRemote.tsx`).
Still to build: the native TLS socket. Computers work exactly as before.

## Android TV and Google TV

These TVs run Google's **Android TV Remote Service** (preinstalled on almost every Android TV and
Google TV; Fire TV doesn't have it). It's what the Google TV phone app uses. It needs no developer
mode and no ADB. It's protocol v2: two TLS services, protobuf messages, and a client certificate
that the TV remembers after pairing.

### Finding TVs

TVs advertise `_androidtvremote2._tcp` over mDNS. The service name is the TV's name ("Living Room
TV"); the TXT record usually has `bt` (the Bluetooth MAC, a handy stable id). The advertised port
is the remote service, 6466; pairing is always on 6467.

The existing discovery in `modules/bedside-native` browses `_bedside._tcp`. A second instance of the
same class browses `_androidtvremote2._tcp` (NWBrowser on iOS, NsdManager on Android) whenever
discovery runs, and reports TVs as their own events, `onTv` / `onTvLost`, so the computer list
never sees them. iOS also lists `_androidtvremote2._tcp` in `NSBonjourServices` in `app.json`.

### The phone's certificate

The TV identifies the phone by its TLS client certificate. Bedside makes one per phone, once:

1. The native module makes an RSA 2048 key pair inside the Keychain (iOS) or Android Keystore. The
   private key never leaves it.
2. `clientCertificate()` in `packages/tv` builds a self-signed X.509 certificate (CN `atvremote`,
   10 years) around the public key and has the native side sign it, then saves it.
3. Every connection to every TV presents that same certificate. Lose it and every TV has to be
   paired again.

Building the certificate in TypeScript keeps the native side small: iOS has no API to create a
certificate, and doing it once for both platforms means both send the same thing.

### Pairing (TCP 6467)

Every message, both directions, is a protobuf `OuterMessage` from Google's `polo.proto`, sent with
a varint length in front. Each carries `protocol_version = 2` and `status = 200`. The phone leads:

| Phone sends | TV answers |
|---|---|
| `pairing_request { service_name: "atvremote", client_name: "<phone>" }` | `pairing_request_ack { server_name }` |
| `options { input_encodings: [{ HEXADECIMAL, 6 }], preferred_role: INPUT }` | `options` |
| `configuration { encoding: { HEXADECIMAL, 6 }, client_role: INPUT }` | `configuration_ack`, and the TV shows a 6-character code |
| `secret { secret }` | `secret_ack`: paired |

The secret proves the phone saw the code and that nobody sits in the middle of the TLS connection:

```
secret = SHA-256( client modulus ‖ client exponent ‖ TV modulus ‖ TV exponent ‖ code[2..6] as 2 bytes )
```

Moduli and exponents are the unsigned big-endian bytes from each side's certificate (no leading
zero). The code's first two hex digits must equal `secret[0]`, so a mistyped code is caught on the
phone before anything is sent. A wrong secret gets status 402. After `secret_ack` the phone closes
the pairing connection and connects to 6466.

### Remote (TCP 6466)

Messages are `RemoteMessage` (proto3), again length-prefixed. The TV leads the handshake:

| TV sends | Phone answers |
|---|---|
| `remote_configure { code1: features, device_info { model, vendor, … } }` | `remote_configure { code1: our features ∩ theirs, device_info { unknown1: 1, unknown2: "1", package_name: "atvremote", app_version: "1.0.0" } }` |
| `remote_set_active` | `remote_set_active { active: features }` |
| `remote_start { started }` | nothing (whether the TV is on or in standby) |
| `remote_set_volume_level { volume_level, volume_max, volume_muted }` | nothing |
| `remote_ping_request { val1 }`, every 5 s when idle | `remote_ping_response { val1 }` |

The TV drops a connection that misses three pings, and the phone treats 16 s of silence as a lost
connection. Features Bedside asks for: ping, key, power, volume and app links. IME (typing into the
TV, and reporting the app in front) is left off at first: some TVs then put "use the keyboard on
your phone" on screen.

After that the phone sends whenever the user taps:

- **Keys:** `remote_key_inject { key_code, direction: SHORT }`. Key codes are Android's: D-pad
  19–22, OK 23, back 4, home 3, play/pause 85, volume up/down 24/25, mute 164, channel up/down
  166/167, digits 7–16, power 26. A held button sends `START_LONG` then `END_LONG`.
- **Volume:** volume keys. The TV reports the new level back with `remote_set_volume_level`, so the
  volume bar can show the real value.
- **Opening apps:** `remote_app_link_launch_request { app_link }`. The TV opens whichever app
  handles the link. Known to work: YouTube `https://www.youtube.com`, Netflix `netflix://`, Prime
  Video `https://app.primevideo.com`. To test on a real TV: JioHotstar `https://www.hotstar.com`
  and Airtel Xstream Play `https://www.airtelxstream.in`. Links into a show (a Netflix title, a
  YouTube video) work the same way.

There's no now-playing title or artwork in this protocol. The TV remote screen shows the TV's name,
whether it's on, and its volume.

### In `packages/tv`

| File | What it does |
|---|---|
| `protobuf.ts` | varints, length-delimited fields, framing and a stream reader |
| `pairing.ts` | pairing messages, the next step for each TV message, the secret |
| `remote.ts` | key, app link and handshake messages; `RemoteSession` answers configure, set active and pings |
| `cert.ts` | reads RSA keys from certificates and builds the phone's certificate |
| `sha256.ts` | SHA-256, so the protocol needs no native crypto |
| `transport.ts` | ports, the service type, the native socket interface, `clientCertificate()` |

Tests: `pnpm --filter @bedside/tv test` (node's test runner, no build step). They check the bytes
against hand-encoded messages, SHA-256 against `node:crypto`, and the certificate with node's X.509
parser.

## Native TLS socket

React Native has no raw TLS socket, and this one needs a client certificate and the server's
certificate, so it's a new local Expo module, `modules/tv-socket`, laid out like
`modules/pinned-socket`. The interface is `TvSocketNative` in `packages/tv/src/transport.ts`:
`publicKey`, `sign`, `certificate`, `saveCertificate`, `connect(id, host, port, fingerprint)`,
`send`, `close`, and events `onOpen { certificate }`, `onData`, `onClose`. Bytes cross as
`Uint8Array` (if events can't carry typed arrays, base64 strings instead).

**iOS:** Network.framework.

- Key: `SecKeyCreateRandomKey` (RSA 2048, `kSecAttrIsPermanent`, a fixed application tag,
  accessible after first unlock). `publicKey` reads `SecKeyCopyExternalRepresentation` (PKCS#1)
  and returns modulus and exponent. `sign` uses `SecKeyCreateSignature` with
  `.rsaSignatureMessagePKCS1v15SHA256`.
- Certificate: saved in the Keychain with `SecItemAdd` (`kSecClassCertificate`), so the Keychain
  pairs it with the key and `SecIdentity` can be fetched.
- Connection: `NWConnection` with `NWProtocolTLS.Options`;
  `sec_protocol_options_set_local_identity` with the identity, and
  `sec_protocol_options_set_verify_block` to accept the TV's self-signed certificate, report its
  DER (from `sec_protocol_metadata`'s peer chain) in `onOpen`, and enforce the pinned fingerprint
  once there is one. `receive` in a loop feeds `onData`.
- SecureTransport would also work but is deprecated; Network.framework matches what discovery
  already uses.

**Android:** `SSLSocket`.

- Key: `KeyPairGenerator` for `AndroidKeyStore`, RSA 2048, purpose sign, digest SHA-256,
  PKCS#1 signature padding. `sign` uses `Signature("SHA256withRSA")`.
- Certificate: the DER saved in the module's private storage. An `X509ExtendedKeyManager` returns
  the Keystore private key and that certificate, so TLS presents it.
- Connection: `SSLContext.getInstance("TLS")` with that key manager and a trust manager that
  reports the TV's certificate and checks the pin, like `pinned-socket` does. A reader thread feeds
  `onData`; writes go through a single-thread executor.

**Trust:** the first pairing accepts the TV's certificate (it's self-signed) and the pairing secret
ties it to the code on screen. After that the app pins its SHA-256, as it does for computers. If
the TV is reset or its remote service's storage is cleared, it makes a new certificate and asks to
pair again.

## In the app

- **Computers sheet:** TVs found on the Wi-Fi and paired TVs appear in the same list as Macs and
  PCs, with a TV icon. Tapping an unpaired TV starts pairing: the TV shows a code, the phone shows
  six boxes for it.
- **Saved per TV:** name, host, the TV's certificate fingerprint, and the `bt` id from mDNS to find
  it again after its address changes. The client certificate is shared by all TVs.
- **TV remote layout:** a D-pad with OK in the middle, back and home, play/pause, volume and mute,
  channel up/down and a number pad (for set-top boxes like the Xstream Box), power, and a row of
  app buttons (Netflix, YouTube, Prime Video, JioHotstar, Airtel Xstream Play). The phone's volume
  buttons drive the TV's volume, as they do for computers.
- **Connection:** opened when the TV remote screen shows, closed in the background, like computers.

## After Android TV

Each is its own PR, behind the same Computers sheet and TV remote layout.

- **LG webOS:** WebSocket to the TV (port 3001 with TLS on recent models, 3000 on older ones),
  found by SSDP. The first `register` shows an accept prompt on the TV and returns a client key to
  keep. Keys go through a second "pointer input" socket the TV hands out; apps open with
  `ssap://system.launcher/launch`.
- **Samsung Tizen:** WebSocket to `wss://<tv>:8002/api/v2/channels/samsung.remote.control` with the
  app name base64 in the URL. The first connection shows an allow prompt and returns a token to
  keep. Keys are `KEY_*` names; apps open by app id through the TV's REST API on port 8001.

Both are plain WebSockets, so they can reuse `pinned-socket`-style native code rather than the raw
TLS socket above.
