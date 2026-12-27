// Lock screen controls and phone volume buttons, iOS. Main thread only.
//
// Both need an active audio session that is playing something, so a bundled
// 1 s silent file loops while either is on (UIBackgroundModes "audio" keeps the
// app, and with it the socket, alive in the background).
//
// Audio session category: .playback. iOS only makes an app the Now Playing app
// when it plays non-mixable audio, and it takes the lock screen's play / pause
// state from whether that app is playing such audio, not from
// MPNowPlayingInfoPropertyPlaybackRate (MPNowPlayingInfoCenter.playbackState is
// macOS-only). So the loop keeps playing, and the session is non-mixable only
// while the computer plays (or a command just woke the app): the lock screen
// shows "pause" then and "play" while the computer is paused, and the app stays
// awake to hear the computer start again. While mixable, music the user plays
// on the phone keeps going, and the app doesn't take over from it.

import AVFoundation
import MediaPlayer
import UIKit

final class BedsideMedia: NSObject {
  private let emit: (String, [String: Any?]) -> Void

  private var remoteEnabled = false
  private var volumeEnabled = false
  private var player: AVAudioPlayer?
  private var interruptionObserver: NSObjectProtocol?
  /// Whether the computer's player is playing, from the last setNowPlaying.
  private var remotePlaying = false
  /// A lock screen command woke the loop until then (see wakeForCommand).
  private var awakeUntil = Date.distantPast
  /// The session's .mixWithOthers as last set; nil when it has to be set again.
  private var mixable: Bool?

  // Now playing
  private var commandTargets: [(MPRemoteCommand, Any)] = []
  private var current: [String: Any] = [:]
  private var artworkKey: String?
  private var artwork: MPMediaItemArtwork?

  // Volume buttons
  private var volumeObservation: NSKeyValueObservation?
  private var volumeView: MPVolumeView?
  private var lastVolume: Float = 0.5
  private var resetting = false
  private var resetGeneration = 0
  private var volumeBefore: Float?

  init(emit: @escaping (String, [String: Any?]) -> Void) {
    self.emit = emit
    super.init()
    interruptionObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
    ) { [weak self] note in
      self?.handleInterruption(note)
    }
  }

  deinit {
    if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
  }

  func shutdown() {
    setVolumeButtonsEnabled(false)
    setRemoteControlsEnabled(false)
    clearNowPlaying()
  }

  // MARK: Audio session + silent loop

  private func updateAudio() {
    guard remoteEnabled || volumeEnabled else {
      player?.stop()
      player = nil
      mixable = nil
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      return
    }
    mixable = nil
    syncSilence()
  }

  /// Lock screen controls show "playing" while the computer plays (or a command
  /// just woke the app), unless the user is playing something on the phone.
  private var looksPlaying: Bool {
    remoteEnabled && (remotePlaying || awakeUntil > Date())
      && !AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint
  }

  /// Keeps the silent loop playing, with the session non-mixable only while
  /// looksPlaying, so the lock screen's play / pause follows the computer.
  private func syncSilence() {
    guard remoteEnabled || volumeEnabled else { return }
    let mix = !looksPlaying
    if mix != mixable {
      let session = AVAudioSession.sharedInstance()
      do {
        try session.setCategory(.playback, mode: .default, options: mix ? [.mixWithOthers] : [])
        try session.setActive(true)
        mixable = mix
      } catch {
        NSLog("bedside: audio session: \(error.localizedDescription)")
      }
    }
    if player == nil {
      player = Self.makeSilentPlayer()
    }
    if let player, !player.isPlaying {
      player.play()
    }
  }

  /// A lock screen command while the loop isn't playing (an interruption stopped
  /// it): the app may have just been resumed from suspension, so play the loop to
  /// stay awake while the command reaches the computer. The next now playing
  /// update (or this timer) puts the session back in step with the computer.
  private func wakeForCommand() {
    guard remoteEnabled, player?.isPlaying != true else { return }
    stayAwake(4)
  }

  /// Looks like it's playing for at least `seconds`, then back in step with the computer.
  private func stayAwake(_ seconds: TimeInterval) {
    awakeUntil = max(awakeUntil, Date().addingTimeInterval(seconds))
    syncSilence()
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds + 0.1) { [weak self] in self?.syncSilence() }
  }

  private func handleInterruption(_ note: Notification) {
    guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
      let type = AVAudioSession.InterruptionType(rawValue: raw)
    else { return }
    if type == .ended {
      // A call or another app took the session; take it back so controls keep working.
      updateAudio()
    }
  }

  private static func makeSilentPlayer() -> AVAudioPlayer? {
    let player: AVAudioPlayer?
    if let url = silenceURL() {
      player = try? AVAudioPlayer(contentsOf: url)
    } else {
      player = try? AVAudioPlayer(data: silentWav(), fileTypeHint: AVFileType.wav.rawValue)
    }
    player?.numberOfLoops = -1
    player?.prepareToPlay()
    return player
  }

  /// bedside_silence.wav from the pod's resource bundle (or the main bundle).
  private static func silenceURL() -> URL? {
    let name = "bedside_silence"
    for bundle in [Bundle(for: BedsideMedia.self), Bundle.main] {
      if let url = bundle.url(forResource: name, withExtension: "wav") { return url }
      if let inner = bundle.url(forResource: "BedsideNative", withExtension: "bundle"),
        let resources = Bundle(url: inner),
        let url = resources.url(forResource: name, withExtension: "wav")
      {
        return url
      }
    }
    return nil
  }

  /// The same 1 s of silence (8 kHz mono 16-bit PCM), built in memory, in case
  /// the resource bundle is missing.
  private static func silentWav() -> Data {
    let rate: UInt32 = 8000
    let size: UInt32 = rate * 2
    var d = Data()
    func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    d.append(contentsOf: Array("RIFF".utf8)); u32(36 + size); d.append(contentsOf: Array("WAVE".utf8))
    d.append(contentsOf: Array("fmt ".utf8)); u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16)
    d.append(contentsOf: Array("data".utf8)); u32(size); d.append(Data(count: Int(size)))
    return d
  }

  // MARK: Lock screen controls

  func setRemoteControlsEnabled(_ on: Bool) {
    guard on != remoteEnabled else { return }
    remoteEnabled = on
    if on {
      addCommands()
      UIApplication.shared.beginReceivingRemoteControlEvents()
    } else {
      removeCommands()
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      UIApplication.shared.endReceivingRemoteControlEvents()
    }
    updateAudio()
    if on {
      // iOS makes an app the Now Playing app once it plays non-mixable audio: do
      // that for a moment even if the computer is paused, so the controls show.
      stayAwake(2)
      publish()
    }
  }

  private func addCommands() {
    let center = MPRemoteCommandCenter.shared()
    func bind(_ command: MPRemoteCommand, _ name: String) {
      command.isEnabled = true
      let token = command.addTarget { [weak self] _ in
        self?.wakeForCommand()
        self?.emit("onRemoteCommand", ["command": name])
        return .success
      }
      commandTargets.append((command, token))
    }
    bind(center.playCommand, "play")
    bind(center.pauseCommand, "pause")
    bind(center.togglePlayPauseCommand, "toggle")
    bind(center.nextTrackCommand, "next")
    bind(center.previousTrackCommand, "prev")
    center.skipForwardCommand.preferredIntervals = [10]
    center.skipBackwardCommand.preferredIntervals = [10]
    bind(center.skipForwardCommand, "skip_fwd")
    bind(center.skipBackwardCommand, "skip_back")

    let seek = center.changePlaybackPositionCommand
    seek.isEnabled = true
    let token = seek.addTarget { [weak self] event in
      guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
      self?.wakeForCommand()
      self?.emit("onRemoteCommand", ["command": "seek_to", "positionMs": event.positionTime * 1000])
      return .success
    }
    commandTargets.append((seek, token))
  }

  private func removeCommands() {
    for (command, token) in commandTargets {
      command.removeTarget(token)
      command.isEnabled = false
    }
    commandTargets.removeAll()
  }

  func setNowPlaying(_ info: NowPlayingInfo) {
    var d: [String: Any] = [
      MPMediaItemPropertyTitle: info.title,
      MPMediaItemPropertyPlaybackDuration: max(info.durationMs, 0) / 1000,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: max(info.positionMs, 0) / 1000,
      MPNowPlayingInfoPropertyPlaybackRate: info.playing ? 1.0 : 0.0,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
    ]
    if let subtitle = info.subtitle, !subtitle.isEmpty {
      d[MPMediaItemPropertyArtist] = subtitle
    }
    current = d
    remotePlaying = info.playing
    let key = (info.artworkUrl?.isEmpty ?? true) ? nil : info.artworkUrl
    if key != artworkKey {
      artworkKey = key
      artwork = nil
      if let key { loadArtwork(key) }
    }
    publish()
    syncSilence()
  }

  func clearNowPlaying() {
    current = [:]
    artworkKey = nil
    artwork = nil
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
  }

  private func publish() {
    guard remoteEnabled, !current.isEmpty else { return }
    var d = current
    if let artwork { d[MPMediaItemPropertyArtwork] = artwork }
    // The rate (1 or 0) with the elapsed time lets the lock screen run the clock;
    // the play / pause button itself follows the session (see syncSilence).
    MPNowPlayingInfoCenter.default().nowPlayingInfo = d
  }

  /// Artwork from an http(s) URL or a data: URL, loaded off the main thread.
  private func loadArtwork(_ key: String) {
    let finish: (Data?) -> Void = { [weak self] data in
      DispatchQueue.main.async {
        guard let self, self.artworkKey == key, let data, let image = UIImage(data: data) else { return }
        self.artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
        self.publish()
      }
    }
    if key.hasPrefix("data:") {
      DispatchQueue.global(qos: .utility).async {
        guard let comma = key.firstIndex(of: ",") else { return finish(nil) }
        let meta = key[..<comma]
        let payload = String(key[key.index(after: comma)...])
        if meta.hasSuffix(";base64") {
          finish(Data(base64Encoded: payload, options: .ignoreUnknownCharacters))
        } else {
          finish(payload.removingPercentEncoding?.data(using: .utf8))
        }
      }
    } else if let url = URL(string: key) {
      URLSession.shared.dataTask(with: url) { data, _, _ in finish(data) }.resume()
    }
  }

  // MARK: Volume buttons

  func setVolumeButtonsEnabled(_ on: Bool) {
    guard on != volumeEnabled else { return }
    volumeEnabled = on
    if on {
      updateAudio()
      startVolumeButtons()
    } else {
      stopVolumeButtons()
      updateAudio()
    }
  }

  private func startVolumeButtons() {
    attachVolumeView()
    let session = AVAudioSession.sharedInstance()
    volumeBefore = session.outputVolume
    lastVolume = session.outputVolume
    volumeObservation = session.observe(\.outputVolume, options: [.new]) { [weak self] _, change in
      guard let value = change.newValue else { return }
      DispatchQueue.main.async { self?.volumeChanged(value) }
    }
    // Start from the middle so both buttons register, also at 0 or full volume.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in self?.resetVolume() }
  }

  private func stopVolumeButtons() {
    volumeObservation?.invalidate()
    volumeObservation = nil
    resetting = false
    if let before = volumeBefore, let slider = volumeSlider() {
      slider.value = before
    }
    volumeBefore = nil
    let view = volumeView
    volumeView = nil
    // Give the slider a moment to apply the restored volume before it leaves the window.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { view?.removeFromSuperview() }
  }

  private func volumeChanged(_ value: Float) {
    guard volumeEnabled else { return }
    if resetting {
      if abs(value - 0.5) < 0.01 {
        resetting = false
        lastVolume = value
      }
      return
    }
    guard abs(value - lastVolume) > 0.001 else { return }
    emit("onVolumeButton", ["direction": value > lastVolume ? "up" : "down"])
    lastVolume = value
    resetVolume()
  }

  /// Puts the system volume back to 0.5 with the hidden MPVolumeView slider, so
  /// the next press in either direction changes it (and fires KVO) again.
  private func resetVolume() {
    guard volumeEnabled else { return }
    attachVolumeView()
    let now = AVAudioSession.sharedInstance().outputVolume
    guard abs(now - 0.5) >= 0.01, let slider = volumeSlider() else {
      lastVolume = now
      return
    }
    resetting = true
    resetGeneration += 1
    let generation = resetGeneration
    slider.value = 0.5
    // If KVO never reports 0.5 (the set was ignored), stop waiting for it.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
      guard let self, self.resetting, self.resetGeneration == generation else { return }
      self.resetting = false
      self.lastVolume = AVAudioSession.sharedInstance().outputVolume
    }
  }

  /// A 1-pt MPVolumeView off screen: its slider sets the system volume, and its
  /// presence in the window keeps the system volume HUD from showing.
  private func attachVolumeView() {
    if volumeView == nil {
      let view = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))
      view.alpha = 0.01
      view.isUserInteractionEnabled = false
      volumeView = view
    }
    if let view = volumeView, view.superview == nil, let window = Self.keyWindow() {
      window.addSubview(view)
    }
  }

  private func volumeSlider() -> UISlider? {
    guard let view = volumeView else { return nil }
    return Self.findSlider(in: view)
  }

  private static func findSlider(in view: UIView) -> UISlider? {
    for sub in view.subviews {
      if let slider = sub as? UISlider { return slider }
      if let slider = findSlider(in: sub) { return slider }
    }
    return nil
  }

  private static func keyWindow() -> UIWindow? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
    return windows.first { $0.isKeyWindow } ?? windows.first
  }
}
