# Changelog

Downloads for every version are on the [Releases](https://github.com/debojitsaha/bedside/releases) page.
To roll back, install the files from an earlier release.

## [Unreleased]

### Added

- **Firefox extension:** `Bedside-extension-firefox.xpi`, signed by Mozilla, for Firefox 140 or
  later. The desktop app connects to Firefox on its own, like it does to Chrome, Edge and Brave (#4).
- **Show Pairing Code** opens the QR code, address, PIN and match code in a small Bedside window,
  light or dark like your system, instead of a page in your browser. It closes once a new phone
  pairs (#3).
- Opening Bedside yourself shows a short "Bedside is running" message that says where its icon is
  (menu bar on Mac, system tray on Windows) and how to pair a phone. It stays quiet when Bedside
  starts at login (#2).
- **Airtel Xstream Box remote:** the phone finds the Xstream Box (or any Android TV) on the Wi-Fi,
  pairs with the code the TV shows, and controls it directly, no computer needed: D-pad, OK,
  back, home, play/pause, volume, mute, channels, a number pad, and Netflix, YouTube, Prime Video,
  JioHotstar and Airtel Xstream Play. TVs appear in the Computers sheet (#9, #8). See
  [`docs/TV.md`](docs/TV.md).

### Changed

- One iPhone file: **Bedside-iphone.ipa** now includes the home screen widget, Siri shortcuts and
  the Apple Watch app, and Bedside-iphone-extras.ipa is gone.

### Fixed

- The play/pause button on the lock screen (iPhone) and in the media notification (Android) now
  follows the computer, also after the phone has been locked for a while, and tapping it still
  reaches the computer (#1).

### Security

- The match code is now 16 characters (64 bits of the certificate fingerprint), so a forged
  certificate can't match it.
- Pairing always asks you to check the match code. A computer found on the Wi-Fi, or a
  `bedside://pair` or `bedside://type` link, no longer skips it, because anyone can announce a
  fingerprint or send a link.
- New **Forget Paired Phones** item in the menu bar and tray: every paired phone loses access,
  for a lost phone or someone who shouldn't have control any more.
- The PIN is no longer written to a pairing page on disk; it only shows in the pairing window. The
  paired-phone list and the key are created readable by you only.
- The Android APK is signed with a private release key instead of the public debug key. Phones
  with an earlier APK have to uninstall it once before installing this one.

## [1.0.0] - 2026-12-27

The first full release: a redesigned phone app, a Bedside tray app on Mac and Windows, and a
browser extension that knows what's on Netflix, YouTube, Prime Video and JioHotstar.

### Phone app (iPhone and Android)

- New design: Plus Jakarta Sans, fully rounded controls, 15 themes, each in light and dark,
  and two icon sets (Material Rounded and Lucide). The home screen icon can follow the theme.
- Pairing by QR code, or by address and PIN with a match code to check you're talking to
  your own computer. Computers on your Wi-Fi show up on their own (discovery).
- Remote: artwork, title and episode, a scrubber, play/pause, jump 10 s (hold to repeat),
  previous/next where the site allows it, skip intro, next episode, subtitles and
  fullscreen with their on/off state.
- Touch area: tap to play or pause, swipe sideways to jump, swipe up or down for volume,
  double-tap a side to jump, with haptics. Shown once in a short guide.
- Volume: buttons, a slider, the touch area, and your phone's own volume buttons.
- Sleep timer: 15, 30, 45 minutes, 1 hour or the end of the episode; fades the volume,
  pauses and sleeps the display.
- Lock screen and notification controls that follow what's playing.
- Quick actions on the app icon, home screen widgets, Siri shortcuts and an Apple Watch app
  (the watch app, iOS widget and Siri shortcuts are in the iPhone extras build).
- Trackpad and keyboard screen, search on Netflix, YouTube, Prime and JioHotstar from the
  phone, playback speed, audio track and up next.
- Several computers: switch between them, forget one with a long press, and wake a
  sleeping Mac or PC with Wake-on-LAN.
- Motion: theme changes spread from where you tap, skeleton loading, auto-dim with tap to
  wake, and clear offline and reconnect states.

### Desktop app (Mac and Windows)

- Bedside tray and menu bar app with the address, PIN, match code and pairing QR code,
  connected phones and extension status, and Start Automatically.
- System volume with level and mute, sleep timer, and a confirmation before quitting.
- Opens searches in your default browser, passes speed, audio and up next to the extension.

### Browser extension (Chrome, Edge, Brave)

- Artwork and episode labels (for example "S1:E3 · Episode name") for each site.
- Subtitles and fullscreen state, playback speed, audio tracks and up next where the site
  supports them.

## [0.1.x] - 2026-12

- Initial preview: pairing, now playing, play/pause, seeking, volume keys and the first
  phone app.
