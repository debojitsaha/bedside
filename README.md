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
| Phone app | `apps/mobile` | Expo SDK 58 + Expo Router, a native module (Swift and Kotlin) for the pinned socket | Typechecks, JS bundle builds; needs a run on a real phone |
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

Not yet: system volume as a slider, sleep timer, trackpad screen, off-LAN relay, Live Activity. See the plan doc for phases.

## Install on your devices

Each device has its own workflow: **build-windows**, **build-macos**, **build-extension**,
**build-android** and **build-ios**. Actions tab → pick one → **Run workflow**, then download the
artifact from the finished run (kept for 14 days). **build** runs all five at once, and so does
pushing a tag like `v0.1.0`.

### Windows PC

1. Download **bedside-windows**, unzip, run `bedside-agent.exe`. Windows SmartScreen warns because
   it isn't signed: **More info → Run anyway**.
2. A bed icon appears in the tray. Its menu has the PIN and **Show Pairing QR Code…**, and
   **Start Automatically** keeps it running after a restart.

### Mac

1. Download **bedside-macos**, unzip, move `bedside.app` to Applications.
2. It isn't notarized, so clear the download flag once, then open it:
   `xattr -dr com.apple.quarantine /Applications/bedside.app`
3. A bed icon appears in the menu bar. Allow **Accessibility** when asked (for keys like fullscreen
   and volume) and **Local Network**.

### Browser extension (Chrome, Edge, Brave), on each computer

1. Download **bedside-extension** and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, **Load unpacked** → the unzipped folder.
3. That's it: the desktop app registers itself with the browser when it starts. The extension popup
   shows **Connected to the bedside agent** while the desktop app runs.

### Android phone

Download **bedside-android**, open `bedside-android.apk` on the phone and allow installing from
this source. Scan the QR code from the desktop app's menu.

### iPhone

GitHub builds an unsigned `bedside.ipa` (artifact **bedside-ios**). iOS only runs apps signed for
your device, so sign and install it from your Mac with [xtool](https://github.com/xtool-org/xtool),
no Xcode needed for this step. A free Apple ID works for 7 days at a time; run the install again
after that.

```sh
brew install xtool-org/tap/xtool
xtool auth                    # sign in with your Apple ID
xtool install bedside.ipa     # iPhone plugged in and unlocked
```

On the iPhone, trust your Apple ID once under Settings → General → VPN & Device Management, and turn
on Developer Mode if iOS asks. Then scan the QR code, or point the Camera app at it: the
`bedside://` link opens the app.

If `xtool install` won't take the app, [Sideloadly](https://sideloadly.io) does the same signing
from a Mac or a Windows PC. With Xcode on a recent macOS, `cd apps/mobile && npx expo run:ios
--device` also works.

### From source, for development

```sh
scripts/fetch-mediaremote-adapter.sh            # macOS only, once
cargo run -p bedside-agent                      # tray app
cargo run -p bedside-agent -- --headless        # terminal: PIN, QR code, live now-playing log
pnpm install && pnpm build:extension            # -> apps/extension/dist
cd apps/mobile && npx expo run:android          # or run:ios --device
```

Ports: 47900 (phones), 127.0.0.1:47901 (extension bridge). The extension ID is fixed:
`bealmpllgnaialbgagbpdhkheeanjifi`.

## Risks to know

- **macOS Now Playing** runs through mediaremote-adapter, which uses `/usr/bin/perl`'s access to
  Apple's private MediaRemote framework. Apple can close this in any macOS release; browser sessions
  keep working through the extension if it does.
- **Site selectors** for skip intro and next episode change when sites redesign; every action also
  falls back to finding a visible button by its label.
- **Netflix** seeking goes through Netflix's own page player, since setting `currentTime` breaks it.

## License

Apache-2.0. See `LICENSE` and `NOTICE`.
