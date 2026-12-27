// Bedside's phone-side native features, iOS: Bonjour discovery of agents and TVs,
// Wake-on-LAN, lock screen controls, volume buttons and a silent app icon change.
// Every UI and audio call runs on the main thread.

import ExpoModulesCore
import UIKit

public final class BedsideNativeModule: Module {
  private var discovery: BedsideDiscovery?
  private var tvDiscovery: BedsideDiscovery?
  private var media: BedsideMedia?

  public func definition() -> ModuleDefinition {
    Name("BedsideNative")

    Events("onService", "onServiceLost", "onTv", "onTvLost", "onRemoteCommand", "onVolumeButton")

    OnCreate {
      let emit: (String, [String: Any?]) -> Void = { [weak self] name, body in
        self?.sendEvent(name, body)
      }
      self.discovery = BedsideDiscovery(emit: emit)
      self.tvDiscovery = BedsideDiscovery(
        type: "_androidtvremote2._tcp", found: "onTv", lost: "onTvLost", emit: emit)
      self.media = BedsideMedia(emit: emit)
    }

    OnDestroy {
      self.discovery?.stop()
      self.tvDiscovery?.stop()
      let media = self.media
      DispatchQueue.main.async { media?.shutdown() }
    }

    // Discovery

    Function("startDiscovery") {
      self.discovery?.start()
      self.tvDiscovery?.start()
    }

    Function("stopDiscovery") {
      self.discovery?.stop()
      self.tvDiscovery?.stop()
    }

    // Wake-on-LAN

    AsyncFunction("wake") { (macs: [String], promise: Promise) in
      BedsideWake.send(macs: macs) { failure in
        if let failure {
          promise.reject("ERR_WAKE", failure)
        } else {
          promise.resolve()
        }
      }
    }

    // Now playing / lock screen

    Function("setNowPlaying") { (info: NowPlayingInfo) in
      DispatchQueue.main.async { self.media?.setNowPlaying(info) }
    }

    Function("clearNowPlaying") {
      DispatchQueue.main.async { self.media?.clearNowPlaying() }
    }

    Function("setRemoteControlsEnabled") { (enabled: Bool) in
      DispatchQueue.main.async { self.media?.setRemoteControlsEnabled(enabled) }
    }

    // Volume buttons

    Function("setVolumeButtonsEnabled") { (enabled: Bool) in
      DispatchQueue.main.async { self.media?.setVolumeButtonsEnabled(enabled) }
    }

    // App icon

    AsyncFunction("setAppIcon") { (name: String?, promise: Promise) in
      BedsideAppIcon.set(name) { ok in promise.resolve(ok) }
    }.runOnQueue(.main)
  }
}

struct NowPlayingInfo: Record {
  @Field var title: String = ""
  @Field var subtitle: String?
  @Field var artworkUrl: String?
  @Field var durationMs: Double = 0
  @Field var positionMs: Double = 0
  @Field var playing: Bool = false
}

enum BedsideAppIcon {
  /// Changes the alternate icon. The private `_setAlternateIconName:completionHandler:`
  /// does it without the system alert; when UIApplication doesn't respond to it
  /// (a future iOS), the public API is used and iOS shows its alert. Main thread only.
  static func set(_ name: String?, done: @escaping (Bool) -> Void) {
    let app = UIApplication.shared
    guard app.supportsAlternateIcons else {
      done(false)
      return
    }
    let selector = NSSelectorFromString("_setAlternateIconName:completionHandler:")
    if app.responds(to: selector), let imp = app.method(for: selector) {
      typealias SetIcon = @convention(c) (
        NSObject, Selector, NSString?, @escaping @convention(block) (NSError?) -> Void
      ) -> Void
      let setIcon = unsafeBitCast(imp, to: SetIcon.self)
      setIcon(app, selector, name as NSString?) { error in
        DispatchQueue.main.async { done(error == nil) }
      }
    } else {
      app.setAlternateIconName(name) { error in
        DispatchQueue.main.async { done(error == nil) }
      }
    }
  }
}
