# Bedside: build spec for phases 1 to 4

Approved by Debojit on Dec 27 2026. Every helper reads this file first. The wire
contract is `packages/protocol/src/index.ts` (already updated; do not change it
without saying so in your report). Rust mirrors it in `apps/agent/src/protocol.rs`.

Naming: the product is **Bedside** everywhere a person sees text (app label,
headers, tray menu, tooltip, pairing page, extension name/popup). Repo, bundle
ids, package names, Bonjour type, URL scheme and file names stay `bedside`.

Commits: author and committer `Debojit Saha <91630658+debojitsaha@users.noreply.github.com>`,
lowercase one-line subjects `add: …`, `update: …`, `fix: …`. No Co-Authored-By, no
trailers. Helpers do not commit or push; the lead does.

## Design system (phone app)

Source of truth: the approved mockups (14 screens). Numbers below are exact.

- Font: Plus Jakarta Sans via `@expo-google-fonts/plus-jakarta-sans` (400, 500, 600,
  700, 800). Sizes: title 28/800, heading 20/700, sheet title 18/700, label 16/600,
  button 14/600–700, body 14/400–500, caption 12–13, badge 10–11/700 letter-spacing
  0.06em, match code 36/800 tabular. Times use tabular digits.
- Styling: NativeWind 4 (`className`), colors from CSS variables set at the root
  (`tailwind.config.js` already maps `bg card fg muted line accent on-accent good bad`).
- Themes: 15 palettes × light/dark. Values (bg, card, text, accent, onAccent):

| Theme | Dark | Light |
| --- | --- | --- |
| Midnight Grape | #0F0B1E #2A1F4A #F2EEFF #7C5CFF #FFFFFF | #F2EEFF #FFFFFF #0F0B1E #7C5CFF #FFFFFF |
| Cyber Lime | #0D0D0D #1F1F1F #F5F5F0 #D4FF3A #0D0D0D | #F5F5F0 #FFFFFF #0D0D0D #D4FF3A #0D0D0D |
| Matcha Latte | #1E2617 #2F3B24 #F4F1E8 #E8B87A #1E2617 | #F4F1E8 #C9D6A3 #2F3B24 #6B8F47 #FFFFFF |
| Peach Pop | #24130C #3B1F14 #FFF4EC #FF8A5B #24130C | #FFF4EC #FFC9A8 #3B1F14 #E84A27 #FFFFFF |
| Ocean Glass | #062A33 #0E5B6B #EAF6F8 #2BA3B5 #062A33 | #EAF6F8 #9ED8E0 #062A33 #2BA3B5 #FFFFFF |
| Midnight Emerald | #071D16 #0E3B2E #D6F7E8 #2E7D5B #FFFFFF | #D6F7E8 #FFFFFF #071D16 #174D38 #FFFFFF |
| Sunset Coral | #351016 #A52E36 #FFE5DE #FF806A #351016 | #FFE5DE #FFFFFF #351016 #E25454 #FFFFFF |
| Arctic Ice | #0B2A3D #104E6F #E6F8FF #4DB6D6 #0B2A3D | #E6F8FF #FFFFFF #0B2A3D #1E7EA0 #FFFFFF |
| Royal Sapphire | #091747 #0D2C8E #E6F0FF #3B82F6 #FFFFFF | #E6F0FF #FFFFFF #091747 #1746A2 #FFFFFF |
| Champagne Gold | #2E1A05 #5C3311 #FFF5E1 #D1A450 #2E1A05 | #FFF5E1 #FFFFFF #2E1A05 #A66B2E #FFFFFF |
| Dusty Rose | #381A27 #6E2D40 #F7E4E9 #C27C92 #381A27 | #F7E4E9 #FFFFFF #381A27 #98546D #FFFFFF |
| Neon Lime | #0B1405 #1F3D0D #EAFED6 #8FD728 #0B1405 | #EAFED6 #FFFFFF #0B1405 #4A7C0E #FFFFFF |
| Teal Ocean | #062C30 #0B6B6E #D9FAF6 #2ED4C7 #062C30 | #D9FAF6 #FFFFFF #062C30 #0FA3A8 #FFFFFF |
| Amethyst | #24103D #4B1E7A #F3E8FF #A56DE2 #FFFFFF | #F3E8FF #FFFFFF #24103D #7038A5 #FFFFFF |
| Burnt Copper | #3B1F0E #6A2E14 #FCE9D8 #D2693C #3B1F0E | #FCE9D8 #FFFFFF #3B1F0E #A14E22 #FFFFFF |

  Derived: `muted` = mix(text 60%, bg 40%); `line` = mix(text 14%, bg 86%).
  good #34C759, bad #FF453A. Defaults: theme Midnight Grape, mode System, icons Material.
- Icons: one `<Icon name size color/>` wrapper, two sets chosen in Appearance:
  Material Symbols Rounded **filled** (default; SVG paths for only the names used,
  generated from `@material-symbols/svg-500/rounded/*-fill.svg` into a TS map) and
  `lucide-react-native` (strokeWidth 2.2). Name map (key: material / lucide):
  chev expand_more/chevron-down, gear settings/settings, film movie/clapperboard,
  b10 replay_10/rotate-ccw, f10 forward_10/rotate-cw, play play_arrow/play,
  pause pause/pause, skip fast_forward/fast-forward, next skip_next/skip-forward,
  prev skip_previous/skip-back, cc subtitles/captions, full fullscreen/maximize,
  tap touch_app/pointer, vd volume_down/volume-1, vu volume_up/volume-2,
  mute volume_off/volume-x, playc play_circle/circle-play, swipe swipe/hand,
  lock lock/lock, close close/x, flash flashlight_on/flashlight, qr qr_code_2/qr-code,
  kb keyboard/keyboard, laptop laptop_mac/laptop, monitor desktop_windows/monitor,
  add add/plus, refresh refresh/refresh-cw, unplug link_off/unplug,
  popcorn theaters/popcorn, puzzle extension/puzzle, wifioff wifi_off/wifi-off,
  back arrow_back_ios_new/chevron-left, palette palette/palette, vib vibration/vibrate,
  timer timer/timer, moon bedtime/moon, info info/info, code code/code,
  right chevron_right/chevron-right, check check_circle/circle-check, tick check/check,
  lr swap_horiz/move-horizontal, ud swap_vert/move-vertical, dbl ads_click/mouse-pointer-click,
  flag sports_score/flag, search search/search, speed speed/gauge,
  lang translate/languages, list queue_play_next/list-video, mouse mouse/mouse,
  power power_settings_new/power, trash delete/trash-2, wifi wifi/wifi.
- Shape: every button fully rounded. Icon buttons are circles (40, 50, 68 for
  play/pause). Labelled buttons and chips are pills (radius 999, padding 11–14 v).
  Cards radius 24; artwork 28; touch area 32; sheets 32 top corners; inputs 20; PIN boxes 18.
- Primary button: accent bg, on-accent text 14/700, full width pill, padding 14.
  Secondary: card bg, 14/600. Destructive text #FF453A.
- Screen padding 18. Gaps per the mockups (12–16 between blocks).

## Screens in app order (phone)

1. **Welcome** (no computers saved): logo 84 accent, "Bedside" 28/800, "Your computer's
   remote, from bed" muted; three rows (circle 44 card bg with accent icon: playc
   "Netflix, YouTube, Prime and more" / "Play, skip intros, subtitles, fullscreen";
   swipe "No need to look" / "A big touch area with haptics"; lock "Private to your
   Wi-Fi" / "Encrypted, no account, no cloud"); spacer; primary "Pair your computer";
   muted 12 "Get the desktop app first" (opens the GitHub releases page).
2. Desktop side (agent): tray menu + pairing page (see Agent).
3. **Scan pairing code**: black bg, white text; circles (rgba white .14) close / flash;
   210 square frame, radius 36, 4px accent border; helper text; nearby computers list
   (Phase 3 discovery) above the bottom pill "Type it instead" (kb icon).
4. **Type it instead**: header (back circle + title 20/700); muted "Both are in the
   Bedside menu on your computer"; ADDRESS input (card, radius 20); PIN six boxes
   (card, 52 high, radius 18, focused box inset 2px accent ring); spacer; primary "Connect".
5. **Check the code**: laptop icon in 88 circle (accent 22% over bg); "Check the code";
   "<name> should show the same code. If it does, you're talking to your own computer.";
   code card radius 28, 36/800; primary "It matches, connect"; secondary "It doesn't match".
   Shown for typed pairing and for discovered computers (QR already carries fp: skip).
6. **Gesture guide** (once, after first pairing): remote at 28% opacity + sheet "The touch
   area" with 4 rows (40 circle bg with accent icon): tap "Tap to play or pause", lr
   "Swipe sideways to jump 10 s", ud "Swipe up or down for volume", dbl "Double-tap a
   side to jump 10 s"; primary "Got it".
7. **Remote**: header row (pill: status dot 8 + computer name 600 + chev; right gear
   circle 40) → artwork card 140 high radius 28 (image cover; fallback gradient accent 60%
   → card with film icon; app badge bottom-left on bg pill) → title 20/700 → subtitle 13
   muted → scrubber 8 high pill track, accent fill, 16 thumb in text color (grows to 22
   while dragging, time bubble above) → times 12 tabular (pos / -remaining) → transport
   (circle 50 b10, accent circle 68 play/pause, circle 50 f10; prev/next circles appear
   left/right of these only when caps have prev/next and site is not Netflix-like) →
   2×2 action pills (Skip intro highlighted, only while cap skip_intro; Next episode or
   Next video; Subtitles; Fullscreen; missing caps hide the pill, grid reflows) → touch
   area flex 1 radius 32 card with tap icon and "Tap · swipe ← → 10 s · ↑ ↓ volume" →
   volume pill (vd icon, 6 high level bar with accent fill = HostMsg volume level, vu).
   Phase 2 adds a timer chip in the header when a sleep timer runs; Phase 3 adds a row of
   small circles under the actions: speed, audio, up next, search, trackpad (only shown
   when available).
   Multiple sessions: horizontal page dots under artwork; swipe the card to switch.
8. Same remote for YouTube (prev/next shown).
9. **Nothing playing**: header; 96 circle card with popcorn icon; "Nothing playing";
   "Start something on <name> and it shows up here"; card row puzzle icon "Browser
   extension" + Connected/Not connected (from HostMsg extension); touch area with
   "Volume swipes still work here". Phase 3: a "Search Netflix/YouTube/Prime" row.
10. **Computers sheet** (tap the pill): title "Computers"; list on bg (laptop for mac,
    monitor for windows; name 600; status Connected (good) / Online · tap to switch /
    Offline; check icon on active); "Add a computer" row in accent; two pills Reconnect /
    Disconnect (bad text). Long-press a row: Forget. Phase 3: "Wake" pill on offline rows.
11. **Offline**: header with red dot; 96 circle rgba(255,69,58,.14) wifioff #FF453A;
    "Can't reach <name>"; "It may be asleep or on another Wi-Fi. Trying again every few
    seconds."; primary Reconnect now (refresh icon); secondary Switch computer;
    Phase 3: secondary "Wake <name>" when macs known.
12. **Settings**: header; group (Computers val count, Appearance val theme name);
    CONTROLS (Haptics toggle, Jump length 5/10/15/30 s, Dim screen after Off/15/30/60 s,
    Phase 2: Phone volume buttons toggle, Lock screen controls toggle); ABOUT (Version,
    Source code link). Group label 11/700 0.06em muted; rows 13×16 padding, separators line.
13. **Appearance**: Mode segment (System/Light/Dark, active pill accent); THEME grid 5
    columns of circles split diagonally bg/accent of the current mode, selected ring
    2px bg + 2px text; theme name under; ICONS segment (Material Rounded / Lucide);
    card row "Home screen icon follows theme" toggle; toast pill (fg bg, bg text, tick
    icon) "Home screen icon updated" at bottom for 2 s after an icon change.
14. **Sleep timer sheet** (Phase 2): timer icon accent + "Sleep timer"; 4 pills 15 min /
    30 min / 45 min / 1 hour (selected accent); pill row flag "End of this episode";
    muted "Then pause, fade the volume over the last minute and sleep the display";
    primary "Start 30 minutes" (or "Cancel timer, 12 min left" when running).
15. Phase 3 sheets: **Speed** (0.5 0.75 1 1.25 1.5 2 pills), **Audio** (track list),
    **Up next** (rows with artwork 56×32 radius 10), **Search** (site chips + text field +
    primary Search), **Trackpad** screen (big card surface: drag = move, tap = click,
    two-finger drag = scroll, buttons Left / Right pills, keyboard pill opens a text
    field that sends `text` and Enter/Backspace keys).

Behaviour: haptic tick on every action (if Haptics on); long-press f10/b10 repeats every
350 ms; auto-dim: after N s without touch, an overlay at 92% black fades in (one touch
removes it, that touch does nothing else); keep screen awake while the remote shows
(expo-keep-awake). Errors in plain words, never raw exceptions.

## Phone native module `modules/bedside-native` (Swift + Kotlin)

New local Expo module, JS API in `modules/bedside-native/index.ts`, optional on web
(`requireOptionalNativeModule`, every call no-ops when null):

- `startDiscovery()` / `stopDiscovery()`; events `onService {name, host, port, fp?, os?}`
  and `onServiceLost {name}` for `_bedside._tcp` (TXT keys `fp`, `name`, `os`).
  iOS NWBrowser + resolve; Android NsdManager.
- `wake(macs: string[]): Promise<void>` — Wake-on-LAN magic packet (6×FF + 16×MAC) as UDP
  broadcast to 255.255.255.255:9 and :7.
- Now playing / lock screen (Phase 2): `setNowPlaying({title, subtitle?, artworkUrl?,
  durationMs, positionMs, playing})`, `clearNowPlaying()`, `setRemoteControlsEnabled(bool)`;
  event `onRemoteCommand {command: 'play'|'pause'|'toggle'|'next'|'prev'|'skip_fwd'|'skip_back'|'seek_to', positionMs?}`.
  iOS: AVAudioSession playback category + mixWithOthers, loop a bundled 1 s silent audio
  file while enabled, MPNowPlayingInfoCenter + MPRemoteCommandCenter (skip intervals 10 s,
  changePlaybackPosition). Android: MediaSessionCompat + foreground service with a
  MediaStyle notification (play/pause, back 10, fwd 10), `FOREGROUND_SERVICE_MEDIA_PLAYBACK`;
  event `onHeartbeat` each second while it runs, for the socket's pings and watchdog
  (JS timers stop in the background on Android).
- Phone volume buttons (Phase 2): `setVolumeButtonsEnabled(bool)`; event
  `onVolumeButton {direction: 'up'|'down'}`. iOS: KVO on AVAudioSession.outputVolume while
  the silent loop plays, reset to 0.5 with a hidden MPVolumeView slider after each press.
  Android: MediaSession with `VolumeProviderCompat` (remote volume), works with the screen
  off while the notification is up.
- `setAppIcon(name: string | null): Promise<boolean>` iOS: silent change through
  `LSApplicationWorkspace`-style private selector `_setAlternateIconName:completionHandler:`
  on UIApplication when it responds, else public `setAlternateIconName`; returns success.
  Android: no-op false (monochrome themed icon instead).
- `pinned-socket` change (existing module): `connect(url, fp)` accepts any certificate when
  `fp === ''` and every `onOpen` carries `{fp}` = SHA-256 hex of the leaf cert seen.

## Agent (Rust, apps/agent)

Phase 1
- Rename visible strings to Bedside (tray title "Bedside · <host>", tooltip, quit item
  "Quit Bedside", pairing page). Menu, top to bottom: "Bedside · <name>"; "Address
  <ip>"; "PIN <pin> · Match code <XXXX-XXXX-XXXX-XXXX>" (first 16 hex of cert fp, uppercase);
  "Show Pairing Code…"; "Forget Paired Phones…"; separator; "● <phone name> connected" per connected phone or
  "No phone connected"; "● Browser extension connected/not connected"; accessibility item
  when needed (mac); separator; "Start Automatically"; "Version x"; separator; "Quit Bedside".
- Pairing window (opened by Show Pairing Code, closes once a phone pairs): Bedside style
  (Plus Jakarta Sans embedded, Midnight Grape #0F0B1E/#2A1F4A/#F2EEFF, light set when the
  system is light), "Pair with Bedside", QR on white radius 22, three small cards
  Address / PIN / Match. Drawn into the app's own window; no page, nothing on disk.
- Bonjour TXT: `fp`, `name`, `os` (mac|windows).
- Tray icon from the new logo: template PNG (mac, black + alpha, 18pt @1x/@2x) and colour
  ICO for Windows (generated assets in apps/agent/assets/).
- OS sessions artwork: macOS adapter artwork data → `data:` URL (resize/skip if > 200 KB);
  Windows SMTC thumbnail → `data:` URL. `site` for browser sessions comes from the extension.
- Send `{t:'extension', connected, browser}` on phone connect and on change.

Phase 2
- `volume` ClientMsg: up/down/mute/set; reply `{t:'volume', level, muted}` after each
  change and on connect. mac: osascript (`output volume`, `output muted`); Windows:
  IAudioEndpointVolume (windows crate). Step 6.25.
- `sleep` ClientMsg: minutes timer or end_of_episode (session pos ≥ dur − 3 s, or the
  session id or title changes); broadcast `{t:'sleep', ends_at, end_of_episode}`; at the end:
  over the last 60 s lower volume in 10 steps, then pause every playing session, sleep the
  display (mac `pmset displaysleepnow`; Windows SendMessage HWND_BROADCAST WM_SYSCOMMAND
  SC_MONITORPOWER 2), then restore the volume level. Cancel restores immediately.
- features in welcome: `["volume","sleep","open","trackpad"]`.

Phase 3
- welcome `macs`: MAC addresses of the interface the phone connected through (fallback all
  non-loopback). Crate `mac_address` or getifaddrs/GetAdaptersAddresses.
- `open` ClientMsg: open in the default browser: netflix `https://www.netflix.com/search?q=`,
  youtube `https://www.youtube.com/results?search_query=`, prime
  `https://www.primevideo.com/search/ref=atv_nb_sug?phrase=`, hotstar
  `https://www.hotstar.com/in/explore?search_query=`; empty query → home page. mac `open`,
  Windows `cmd /C start "" <url>`.
- Media `value` passes through to the extension (`set_speed`, `set_audio`, `play_item`).
- Trackpad: move/click/button/scroll/text/key already exist from remote-duo; make sure they
  work and accessibility prompts are clear.

## Extension (apps/extension)

- Name "Bedside" in manifest and popup.
- Send `site` (netflix, youtube, prime, hotstar, …) on each session.
- Artwork: YouTube `https://i.ytimg.com/vi/<id>/hqdefault.jpg` (id from URL `v=` or
  /shorts/); Netflix: box art from the page (`og:image`, the player's title card image,
  or `navigator.mediaSession.metadata.artwork`), cached per title; Prime/Hotstar: og:image or
  mediaSession artwork. Subtitle "S1:E3 · Episode name" where the page shows it.
- Phase 3 per site, with caps only when supported: speed (`video.playbackRate`, YouTube
  via its player API in the MAIN world), audio tracks (Netflix player API
  getAudioTrackList/setAudioTrack, YouTube getAvailableAudioTracks / setAudioTrack when
  present), up next (YouTube: next video + playlist/related items from the page; Netflix:
  next episode only).

## Phase 2 and 4 extras (phone, native targets)

- Quick actions (expo-quick-actions): Play/Pause, Skip intro, Sleep timer 30 min, Switch computer.
- Deep links `bedside://do/<action>` (play_pause, next, prev, skip_intro, fwd, back,
  sleep30, mute) handled by the app on open (connect if needed, send, show remote). These
  power widgets, Siri Shortcuts ("Open URL") and the watch fallback.
- iOS widget (WidgetKit, @bacons/apple-targets): small and medium, Bedside logo, last known
  title, buttons as `Link`s to deep links. Android widget (react-native-android-widget):
  same, click actions open deep links.
- Phase 4 iOS: App Intents (Play/Pause, Skip intro, Sleep timer) that open the app with the
  deep link; Apple Watch app (SwiftUI, WatchConnectivity → phone relays to computer) with
  play/pause, ±10 s, volume. Both via @bacons/apple-targets; if the unsigned CI build or
  Sideloadly can't take them, they stay behind a flag and the report says so.

## Testing

- `pnpm -r typecheck`, `cargo test` (Linux), extension build, `npx expo export` for
  ios/android/web.
- Web demo mode for screenshots: `?demo=<screen>` (welcome, scan, type, match, guide,
  remote-netflix, remote-youtube, idle, switcher, offline, settings, appearance, sleep,
  speed, audio, upnext, search, trackpad) renders the screen with mock data and no socket;
  the lead screenshots it with obscura.
- CI: build-ios, build-android, build-macos, build-windows, build-extension.
