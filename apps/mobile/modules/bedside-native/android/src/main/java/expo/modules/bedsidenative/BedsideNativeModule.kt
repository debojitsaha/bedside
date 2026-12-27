// Bedside's phone-side native features, Android: NSD discovery of agents and TVs,
// Wake-on-LAN, lock screen / notification controls and volume buttons through a
// MediaSession. Same JS API and events as the Swift side.

package expo.modules.bedsidenative

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class BedsideNativeModule : Module() {
  private var discovery: BedsideDiscovery? = null
  private var tvDiscovery: BedsideDiscovery? = null

  override fun definition() = ModuleDefinition {
    Name("BedsideNative")

    Events("onService", "onServiceLost", "onTv", "onTvLost", "onRemoteCommand", "onVolumeButton", "onHeartbeat")

    OnCreate {
      BedsideMedia.onCommand = { command, positionMs ->
        val body = mutableMapOf<String, Any?>("command" to command)
        if (positionMs != null) body["positionMs"] = positionMs
        sendEvent("onRemoteCommand", body)
      }
      BedsideMedia.onVolume = { direction ->
        sendEvent("onVolumeButton", mapOf("direction" to direction))
      }
      BedsideMedia.onHeartbeat = { sendEvent("onHeartbeat") }
    }

    OnDestroy {
      discovery?.stop()
      discovery = null
      tvDiscovery?.stop()
      tvDiscovery = null
      BedsideMedia.onCommand = null
      BedsideMedia.onVolume = null
      BedsideMedia.onHeartbeat = null
      appContext.reactContext?.let { BedsideMedia.shutdown(it) }
    }

    // Discovery

    Function("startDiscovery") {
      val context = appContext.reactContext
      if (context != null) {
        val d = discovery ?: BedsideDiscovery(context) { name, body -> sendEvent(name, body) }
        discovery = d
        d.start()
        val tv = tvDiscovery
          ?: BedsideDiscovery(context, "_androidtvremote2._tcp", "onTv", "onTvLost") { name, body -> sendEvent(name, body) }
        tvDiscovery = tv
        tv.start()
      }
    }

    Function("stopDiscovery") {
      discovery?.stop()
      tvDiscovery?.stop()
    }

    // Wake-on-LAN (runs off the main thread, as every AsyncFunction here does)

    AsyncFunction("wake") { macs: List<String> ->
      BedsideWake.send(macs)
    }

    // Now playing / lock screen

    Function("setNowPlaying") { info: NowPlayingInfo ->
      appContext.reactContext?.let { BedsideMedia.setNowPlaying(it, info) }
    }

    Function("clearNowPlaying") {
      appContext.reactContext?.let { BedsideMedia.clearNowPlaying(it) }
    }

    Function("setRemoteControlsEnabled") { enabled: Boolean ->
      appContext.reactContext?.let { BedsideMedia.setRemoteControlsEnabled(it, enabled) }
    }

    // Volume buttons

    Function("setVolumeButtonsEnabled") { enabled: Boolean ->
      appContext.reactContext?.let { BedsideMedia.setVolumeButtonsEnabled(it, enabled) }
    }

    // App icon: Android uses the monochrome themed icon instead.

    AsyncFunction("setAppIcon") { _: String? ->
      false
    }
  }
}

class NowPlayingInfo : Record {
  @Field val title: String = ""
  @Field val subtitle: String? = null
  @Field val artworkUrl: String? = null
  @Field val durationMs: Double = 0.0
  @Field val positionMs: Double = 0.0
  @Field val playing: Boolean = false
}
