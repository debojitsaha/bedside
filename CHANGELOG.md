# Changelog

Downloads for every version are on the [Releases](https://github.com/debojitsaha/bedside/releases) page.
To roll back, install the files from an earlier release.

## [Unreleased]

### Security

- The match code is now 16 characters (64 bits of the certificate fingerprint), so a forged
  certificate can't match it.
- Pairing always asks you to check the match code. A computer found on the Wi-Fi, or a
  `bedside://pair` or `bedside://type` link, no longer skips it, because anyone can announce a
  fingerprint or send a link.
- New **Forget Paired Phones** item in the menu bar and tray: every paired phone loses access,
  for a lost phone or someone who shouldn't have control any more.
- The pairing page is written to your own Bedside folder instead of the shared temp folder, and
  the paired-phone list, the key and the pairing page are created readable by you only.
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
