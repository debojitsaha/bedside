<p align="center">
  <img src="assets/brand/logo-accent.svg" width="96" height="96" alt="Bedside logo">
</p>

<h1 align="center">Bedside</h1>

<p align="center"><b>Your computer's remote, from bed.</b></p>

<p align="center">
  <a href="https://github.com/debojitsaha/bedside/releases/latest"><img src="https://img.shields.io/github/v/release/debojitsaha/bedside?label=latest&color=7C5CFF" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/debojitsaha/bedside?color=7C5CFF" alt="License: Apache-2.0"></a>
  <a href="https://debojitsaha.github.io/bedside/"><img src="https://img.shields.io/badge/site-debojitsaha.github.io%2Fbedside-7C5CFF" alt="Website"></a>
</p>

Bedside turns your iPhone or Android phone into a remote for whatever is playing on your Mac or
Windows PC: Netflix, YouTube, Prime Video, JioHotstar, Spotify, VLC and anything else that plays,
on the built-in screen or an external monitor. Play, pause, skip the intro, turn on subtitles, go
fullscreen and change the volume without getting up. It works over your own Wi-Fi, encrypted,
with no account and no cloud.

## Download

Get the desktop app for your computer and the phone app for your phone. The bundles have both,
plus the browser extension. You can also pick files on the [download page](https://debojitsaha.github.io/bedside/#download).

| File | What's inside | For |
| --- | --- | --- |
| [**Bedside-mac-bundle.zip**](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-mac-bundle.zip) | Bedside.app, browser extension, iPhone app (.ipa), INSTALL.txt | Mac + iPhone |
| [**Bedside-windows-bundle.zip**](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-windows-bundle.zip) | bedside-agent.exe, browser extension, Android app (.apk), INSTALL.txt | Windows + Android |
| [**Bedside-all.zip**](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-all.zip) | Every file below in one zip | Everyone |
| [Bedside-mac.zip](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-mac.zip) | Bedside.app (Apple silicon, macOS 13 or later) | Mac |
| [Bedside-windows.zip](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-windows.zip) | bedside-agent.exe, LICENSE, NOTICE (Windows 10 or 11) | Windows |
| [Bedside-extension.zip](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-extension.zip) | Browser extension for Chrome, Edge and Brave | Any computer |
| [Bedside-extension-firefox.xpi](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-extension-firefox.xpi) | Browser extension for Firefox 140 or later | Any computer |
| [Bedside-iphone.ipa](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-iphone.ipa) | iPhone app | iPhone |
| [Bedside-iphone-extras.ipa](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-iphone-extras.ipa) | iPhone app plus home screen widget, Siri shortcuts and Apple Watch app | iPhone |
| [Bedside-android.apk](https://github.com/debojitsaha/bedside/releases/latest/download/Bedside-android.apk) | Android app | Android |

Older versions are on the [Releases](https://github.com/debojitsaha/bedside/releases) page; what changed is in the [CHANGELOG](CHANGELOG.md).

## Screens

<p align="center">
  <img src="docs/screens/remote.png" width="200" alt="Remote playing a YouTube video, with artwork, scrubber and controls">
  <img src="docs/screens/appearance.png" width="200" alt="Appearance: mode, 15 themes and icon sets">
  <img src="docs/screens/switcher.png" width="200" alt="Computers sheet with a Mac and a Windows PC">
  <img src="docs/screens/sleep.png" width="200" alt="Sleep timer">
</p>

<details>
<summary><b>See more screens</b></summary>

<br>

| | | | |
| :-: | :-: | :-: | :-: |
| <img src="docs/screens/welcome.png" width="180" alt="Welcome screen"><br>Welcome | <img src="docs/screens/match.png" width="180" alt="Check the match code when pairing"><br>Check the code | <img src="docs/screens/search.png" width="180" alt="Search Netflix, YouTube, Prime or Hotstar"><br>Search | <img src="docs/screens/settings.png" width="180" alt="Settings"><br>Settings |

The trackpad, speed, audio, up next and the rest are in the live gallery below.

</details>

**Try them live:** the [screen gallery](https://debojitsaha.github.io/bedside/#screens) runs the real
app screens in your browser, in all 15 themes, light or dark, with either icon set.

<details id="features">
<summary><h2>Features</h2></summary>

**Phone app (iPhone and Android)**
- Remote with artwork, title and episode, a scrubber, play/pause, jump 10 s, previous/next,
  skip intro, next episode, subtitles and fullscreen (with their on/off state).
- A big touch area: tap to pause, swipe sideways to jump, swipe up or down for volume, with haptics.
- Volume buttons, a slider, and your phone's own volume buttons.
- Sleep timer (15 min to 1 hour, or the end of the episode): fades the volume, pauses and sleeps the display.
- Lock screen controls, quick actions, home screen widgets, Siri shortcuts and an Apple Watch app.
- Trackpad and keyboard, search Netflix, YouTube, Prime or JioHotstar, playback speed, audio track, up next.
- Several computers: switch in a tap, long-press to forget, wake a sleeping one with Wake-on-LAN.
- 15 themes in light and dark, Material Rounded or Lucide icons, an app icon that follows the theme.

**Desktop app (Mac and Windows)**
- Lives in the menu bar or tray: a pairing window with the QR code, address, PIN and match code,
  connected phones and extension status, Start Automatically, and a confirmation before quitting.
- Controls every app that reports to the system's media controls (macOS Now Playing, Windows media
  controls), plus system volume, keyboard and pointer.

**Browser extension (Chrome, Edge, Brave, Firefox)**
- Netflix, YouTube, Prime Video and JioHotstar: artwork, episode names, skip intro/recap/ads, next
  episode, subtitles, fullscreen, speed, audio tracks and up next where the site supports them.

</details>

<details id="install">
<summary><h2>Installation</h2></summary>

Bedside isn't in the app stores, so each device needs one extra step. The bundles include an
`INSTALL.txt` with the same steps.

### Mac

1. Unzip and move **Bedside.app** to Applications.
2. It isn't notarized, so the first time right-click it and choose **Open**, or run
   `xattr -dr com.apple.quarantine /Applications/Bedside.app`.
3. A Bedside icon appears in the menu bar, and a short message says Bedside is running. Allow **Local Network**, and allow **Accessibility** when
   asked (fullscreen, volume keys, the keyboard and the trackpad need it).

Needs an Apple silicon Mac with macOS 13 or later.

### Windows

1. Unzip to a folder you'll keep and run **bedside-agent.exe**.
2. It isn't signed, so SmartScreen warns: **More info → Run anyway**.
3. A Bedside icon appears in the tray (maybe behind the **^** arrow), and a short message says
   Bedside is running. Turn on **Start Automatically** in its menu.

### Browser extension (Chrome, Edge, Brave), on each computer

1. Unzip **Bedside-extension** somewhere you'll keep.
2. Open `chrome://extensions`, turn on **Developer mode**, **Load unpacked** → pick the folder.
3. The desktop app registers itself with the browser when it starts; the extension popup shows
   **Connected** while it runs.

### Firefox, on each computer

1. Download **Bedside-extension-firefox.xpi**, drag it into a Firefox window (140 or later) and click
   **Add**.
2. The desktop app connects to it on its own; the extension popup shows **Connected** while it runs.

### iPhone

iOS only runs apps signed for your device, so you sign the `.ipa` with your own Apple ID:

1. Install [Sideloadly](https://sideloadly.io) on your Mac or PC, plug in the iPhone and drag in
   **Bedside-iphone.ipa**. Sign in with your Apple ID.
2. On the iPhone: Settings → General → VPN & Device Management → trust your Apple ID, then turn on
   **Developer Mode** (Settings → Privacy & Security) when iOS asks.
3. With a free Apple ID the app runs for 7 days; install it again after that.

**Bedside-iphone-extras.ipa** adds the home screen widget, Siri shortcuts and the Apple Watch app.
If Sideloadly can't sign it with your Apple ID, use the plain one.

### Android

Download **Bedside-android.apk** on the phone, open it and allow installing from your browser or
files app.

To check a download wasn't altered, compare it with
[SHA256SUMS.txt](https://github.com/debojitsaha/bedside/releases/latest/download/SHA256SUMS.txt) (`shasum -a 256 <file>`).

</details>

## Pairing

1. On the computer, open the Bedside menu → **Show Pairing Code**.
2. In the app, **Pair your computer** → scan the QR code. On iPhone, pointing the Camera app at it
   works too (the `bedside://` link opens the app, which then asks you to check the match code).
3. Or tap **Type it instead**, enter the address and the 6-digit PIN, and check that the **match code**
   on the phone is the same as the one in the computer's menu.

Computers on your Wi-Fi also show up under **Nearby** on their own. Lost a phone? Choose **Forget
Paired Phones** in the Bedside menu, then pair your own phones again.

## Privacy

- Your phone talks straight to your computer over your local Wi-Fi. Nothing goes through a server.
- The connection is encrypted (TLS), and the phone pins your computer's certificate when you pair,
  so another device can't pretend to be it.
- No account, no cloud, no analytics, in the apps or on the website.

## Rollback

Every version stays on the [Releases](https://github.com/debojitsaha/bedside/releases) page. To go
back, download the files from an earlier release and install them over the current ones.

## Architecture

```mermaid
flowchart LR
  phone["Phone app<br/>(iPhone, Android)"] -- "WSS over your Wi-Fi<br/>TLS, pinned certificate" --> agent["Desktop app<br/>(Mac, Windows tray)"]
  agent -- "Now Playing (macOS)<br/>SMTC (Windows)" --> os["Media apps<br/>Spotify, VLC, Music…"]
  agent --> sys["Volume, keyboard,<br/>trackpad, display sleep"]
  agent -- "Native Messaging" --> ext["Browser extension"]
  ext --> sites["Netflix, YouTube,<br/>Prime Video, JioHotstar"]
```

- **Phone app** (Expo, React Native): the remote. Finds computers with Bonjour, pairs once by QR
  code or address + PIN, then keeps an encrypted WebSocket open while you use it.
- **Desktop app** (Rust): a menu bar / tray app that accepts the phone, reads and controls what's
  playing through the OS media APIs, and handles volume, keyboard, trackpad, sleep timer and
  display sleep.
- **Browser extension** (Manifest V3): talks to the desktop app through Native Messaging and drives
  the site players directly, for artwork, episode names, skip intro, subtitles, speed, audio and up next.
- **Protocol** (`packages/protocol`): one set of zod schemas shared by all three, so every message is
  checked on both ends.

<details id="build">
<summary><h2>Building from source</h2></summary>

| Part | Path | Stack |
| --- | --- | --- |
| Desktop app | `apps/agent` | Rust tray app, Bonjour, WSS with certificate pinning |
| Phone app | `apps/mobile` | Expo + Expo Router, NativeWind, a native module (Swift and Kotlin) for the pinned socket, discovery, lock screen and volume buttons |
| Browser extension | `apps/extension` | MV3, TypeScript, esbuild |
| Protocol | `packages/protocol` | zod schemas shared by the phone and the extension, see [`docs/PROTOCOL.md`](docs/PROTOCOL.md) |
| TV remote | `packages/tv` | Android TV Remote protocol v2 (groundwork, not in the app yet), see [`docs/TV.md`](docs/TV.md) |

```sh
scripts/fetch-mediaremote-adapter.sh            # macOS only, once
cargo run -p bedside-agent                      # tray app
cargo run -p bedside-agent -- --headless        # terminal: PIN, QR code, live now-playing log
pnpm install && pnpm build:extension            # -> apps/extension/dist and dist-firefox
cd apps/mobile && npx expo run:android          # or run:ios --device
cd apps/mobile && npx expo start --web          # web preview; add ?demo=remote-netflix for sample data
```

Ports: 47900 (phones), 127.0.0.1:47901 (extension bridge). The extension ID is fixed:
`bealmpllgnaialbgagbpdhkheeanjifi`.

CI: each platform has its own workflow (**build-windows**, **build-macos**, **build-extension**,
**build-android**, **build-ios**, **build-ios-extras**; **build** runs them all). Pushing a tag like
`v1.0.0` runs **release**, which builds everything and publishes the files above on a GitHub Release.
**pages** publishes the website and screen gallery from `site/`.

### Known limits

- **macOS Now Playing** goes through [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter),
  which uses `/usr/bin/perl`'s access to Apple's private MediaRemote framework. Apple can close this
  in any macOS release; browser sessions keep working through the extension if it does.
- **Site buttons** for skip intro and next episode change when sites redesign; every action also falls
  back to finding a visible button by its label.
- **Netflix** seeking goes through Netflix's own page player, since setting `currentTime` breaks it.

</details>

<details id="credits">
<summary><h2>Credits and license</h2></summary>

Apache-2.0, see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

The desktop app started from [Remote Duo Host](https://github.com/iRunTech/remote-duo) by iRunTech
(Apache-2.0): pairing, TLS identity, Bonjour, input injection and the tray came from there, and
files adapted from it say so at the top. "Remote Duo" and its icon are trademarks of iRunTech; Bedside
is not affiliated with or endorsed by iRunTech. On macOS, Bedside uses
[mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) (BSD 3-Clause).

</details>
