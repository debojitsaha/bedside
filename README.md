# bedside

Control what's playing on your Mac or Windows PC from your phone, from bed. Netflix, YouTube,
Prime Video, JioHotstar, Spotify, VLC or anything else that plays, on the built-in screen or an
external monitor.

```
iPhone app ──wss (pinned TLS, LAN)──▶ desktop agent ──▶ OS media (Windows SMTC / macOS Now Playing)
                                           │          ├─▶ keyboard + trackpad
                                           │          └─▶ volume keys
                                           └─Native Messaging─▶ browser extension ─▶ Netflix, YouTube, Prime, JioHotstar
```

| Part | Path | Stack | State |
| --- | --- | --- | --- |
| Desktop agent | `apps/agent` | Rust, tray app, Bonjour, WSS with cert pinning | Builds and tests on Linux; Windows media module type-checks; CI builds macOS and Windows |
| Phone app | `apps/mobile` | Expo SDK 58 + Expo Router, a Swift module for the pinned socket | Typechecks, JS bundle builds; needs a run on a real iPhone |
| Browser extension | `apps/extension` | MV3, TypeScript, esbuild | Typechecks and builds; site selectors need checking on the live sites |
| Protocol | `packages/protocol` | zod schemas shared by phone and extension | See `docs/PROTOCOL.md` |

The agent started from [Remote Duo Host](https://github.com/iRunTech/remote-duo) (Apache-2.0):
pairing, TLS identity, Bonjour, input injection and the tray came from there. bedside adds the media
layer, the extension bridge and its own phone app. See `NOTICE`.

## What works in this first cut

- **Pairing:** QR code (or the PIN) from the tray menu; the phone pins the agent's certificate.
- **Now playing:** title, artist, artwork, position and duration for every OS media session and
  every streaming tab, merged into one list; playing sessions first.
- **Control:** play/pause, ±10 s, scrub to any point, next/previous where the app allows it.
- **Streaming extras (extension):** skip intro/recap/ad, next episode, subtitles.
- **Always:** volume up/down/mute and fullscreen (`f`) through OS key events, a gesture pad (tap,
  swipe ← → to jump, ↑ ↓ for volume) with haptics.
- **Theme:** System / Light / Dark in the phone app and the extension popup.

Not yet: system volume as a slider, sleep timer, trackpad screen, Android, off-LAN relay, Live
Activity. See the plan doc for phases.

## Run it

### Agent

```sh
# macOS only, once: build the Now Playing helper into vendor/
scripts/fetch-mediaremote-adapter.sh

cargo run -p bedside-agent             # tray app
cargo run -p bedside-agent -- --headless   # terminal: prints the PIN, a QR code and what's playing
```

macOS asks for Accessibility (keyboard keys, fullscreen, trackpad) and Local Network the first time.
Ports: 47900 (phones), 127.0.0.1:47901 (extension bridge).

### Browser extension (Chrome, Edge, Brave)

```sh
pnpm install
pnpm build:extension        # -> apps/extension/dist
```

1. Open `chrome://extensions`, turn on Developer mode, **Load unpacked** → `apps/extension/dist`.
   The extension ID is fixed: `bealmpllgnaialbgagbpdhkheeanjifi`.
2. Register the agent as its Native Messaging host, with the full path to the built agent:
   - macOS/Linux: `scripts/install-native-host.sh "$PWD/target/debug/bedside-agent"`
   - Windows: `powershell -ExecutionPolicy Bypass -File scripts\install-native-host.ps1 .\target\debug\bedside-agent.exe`
3. The popup shows "Connected to the bedside agent" while the agent runs.

### iPhone app (no App Store needed)

Needs a Mac with Xcode and your iPhone on a cable once.

```sh
pnpm install
cd apps/mobile
npx expo prebuild -p ios
npx expo run:ios --device     # pick your iPhone; sign with your Apple ID in Xcode if asked
```

Then scan the QR code from the agent's tray menu (or with the Camera app: the `bedside://` link opens
the app). A free Apple ID signs apps for 7 days; a paid developer account for a year.

## Risks to know

- **macOS Now Playing** runs through mediaremote-adapter, which uses `/usr/bin/perl`'s access to
  Apple's private MediaRemote framework. Apple can close this in any macOS release; browser sessions
  keep working through the extension if it does.
- **Site selectors** for skip intro and next episode change when sites redesign; every action also
  falls back to finding a visible button by its label.
- **Netflix** seeking goes through Netflix's own page player, since setting `currentTime` breaks it.

## License

Apache-2.0. See `LICENSE` and `NOTICE`.
