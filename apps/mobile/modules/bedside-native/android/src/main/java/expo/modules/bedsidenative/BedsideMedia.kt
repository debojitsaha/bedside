// Lock screen / notification controls and phone volume buttons, Android.
//
// One MediaSessionCompat lives while lock screen controls or volume buttons are
// on, and BedsideMediaService keeps it (and the app's socket) alive in the
// foreground with a MediaStyle notification: back 10, play/pause, forward 10.
// Volume buttons: the session switches to remote playback with a relative
// VolumeProviderCompat, so presses arrive here instead of changing the phone's
// volume, also with the screen off while the notification is up.
// React Native stops JS timers while the app is in the background, and with
// them the socket's pings, so the computer would drop the phone after 20 s and
// the lock screen would stop following it. While the service keeps the app up,
// a heartbeat each second stands in for those timers (see connection.tsx).
// All state is touched on the main thread only.

package expo.modules.bedsidenative

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import android.util.Base64
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.media.VolumeProviderCompat
import androidx.media.app.NotificationCompat.MediaStyle
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.util.concurrent.Executors

object BedsideMedia {
  const val NOTIFICATION_ID = 0xBED5
  const val ACTION_TOGGLE = "expo.modules.bedsidenative.TOGGLE"
  const val ACTION_BACK = "expo.modules.bedsidenative.BACK10"
  const val ACTION_FWD = "expo.modules.bedsidenative.FWD10"
  private const val CHANNEL = "bedside_now_playing"
  private const val TAG = "BedsideMedia"
  private const val CUSTOM_BACK = "bedside_back10"
  private const val CUSTOM_FWD = "bedside_fwd10"
  private const val ARTWORK_MAX_PX = 512
  private const val HEARTBEAT_MS = 1000L

  /** (command, positionMs) → JS onRemoteCommand. */
  @Volatile var onCommand: ((String, Double?) -> Unit)? = null
  /** "up" | "down" → JS onVolumeButton. */
  @Volatile var onVolume: ((String) -> Unit)? = null
  /** Each second while active → JS onHeartbeat. */
  @Volatile var onHeartbeat: (() -> Unit)? = null

  private val main = Handler(Looper.getMainLooper())
  private val io = Executors.newSingleThreadExecutor()

  private var session: MediaSessionCompat? = null
  private var remoteEnabled = false
  private var volumeEnabled = false
  private var info: NowPlayingInfo? = null
  private var artworkKey: String? = null
  private var artwork: Bitmap? = null

  /** Set by BedsideMediaService while it runs. */
  internal var serviceRunning = false

  /** The service should keep running while this is true. */
  internal val active: Boolean get() = remoteEnabled || volumeEnabled

  // MARK: API (any thread)

  fun setRemoteControlsEnabled(context: Context, on: Boolean) = onMain(context) { ctx ->
    if (on == remoteEnabled) return@onMain
    remoteEnabled = on
    update(ctx)
  }

  fun setVolumeButtonsEnabled(context: Context, on: Boolean) = onMain(context) { ctx ->
    if (on == volumeEnabled) return@onMain
    volumeEnabled = on
    update(ctx)
  }

  fun setNowPlaying(context: Context, value: NowPlayingInfo) = onMain(context) { ctx ->
    info = value
    val key = value.artworkUrl?.takeIf { it.isNotEmpty() }
    if (key != artworkKey) {
      artworkKey = key
      artwork = null
      if (key != null) loadArtwork(ctx, key)
    }
    publish(ctx)
  }

  fun clearNowPlaying(context: Context) = onMain(context) { ctx ->
    info = null
    artworkKey = null
    artwork = null
    publish(ctx)
  }

  fun shutdown(context: Context) = onMain(context) { ctx ->
    remoteEnabled = false
    volumeEnabled = false
    info = null
    artworkKey = null
    artwork = null
    update(ctx)
  }

  /** From the notification's buttons, through BedsideMediaService. */
  internal fun command(name: String, positionMs: Double? = null) {
    onCommand?.invoke(name, positionMs)
  }

  private fun onMain(context: Context, block: (Context) -> Unit) {
    val ctx = context.applicationContext
    if (Looper.myLooper() == Looper.getMainLooper()) block(ctx) else main.post { block(ctx) }
  }

  // MARK: Session + service (main thread)

  private fun update(ctx: Context) {
    main.removeCallbacks(heartbeat)
    if (!active) {
      if (serviceRunning) ctx.stopService(Intent(ctx, BedsideMediaService::class.java))
      session?.run {
        isActive = false
        release()
      }
      session = null
      return
    }
    val s = session ?: MediaSessionCompat(ctx, "Bedside").also {
      it.setCallback(callback, main)
      it.isActive = true
      session = it
    }
    if (volumeEnabled) s.setPlaybackToRemote(volumeProvider) else s.setPlaybackToLocal(AudioManager.STREAM_MUSIC)
    publish(ctx)
    if (!serviceRunning) {
      try {
        ContextCompat.startForegroundService(ctx, Intent(ctx, BedsideMediaService::class.java))
      } catch (e: Exception) {
        // Android 12+ refuses a foreground service started from the background.
        Log.w(TAG, "couldn't start the media service", e)
      }
    }
    main.postDelayed(heartbeat, HEARTBEAT_MS)
  }

  private val heartbeat = object : Runnable {
    override fun run() {
      onHeartbeat?.invoke()
      main.postDelayed(this, HEARTBEAT_MS)
    }
  }

  private fun publish(ctx: Context) {
    val s = session ?: return
    val i = info
    val metadata = MediaMetadataCompat.Builder()
      .putString(MediaMetadataCompat.METADATA_KEY_TITLE, i?.title?.takeIf { it.isNotEmpty() } ?: "Bedside")
      .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, i?.subtitle ?: "")
      .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, (i?.durationMs ?: 0.0).toLong().coerceAtLeast(0))
    artwork?.let { metadata.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, it) }
    s.setMetadata(metadata.build())

    val playing = i?.playing == true
    val state = PlaybackStateCompat.Builder()
      // No SKIP_TO_NEXT / PREVIOUS: Android 13+ media controls then show the two
      // custom actions (back 10, forward 10) in those slots.
      .setActions(
        PlaybackStateCompat.ACTION_PLAY or PlaybackStateCompat.ACTION_PAUSE or
          PlaybackStateCompat.ACTION_PLAY_PAUSE or PlaybackStateCompat.ACTION_SEEK_TO or
          PlaybackStateCompat.ACTION_FAST_FORWARD or PlaybackStateCompat.ACTION_REWIND
      )
      .setState(
        if (playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
        (i?.positionMs ?: 0.0).toLong().coerceAtLeast(0),
        if (playing) 1f else 0f,
        SystemClock.elapsedRealtime()
      )
      .addCustomAction(
        PlaybackStateCompat.CustomAction.Builder(CUSTOM_BACK, "Back 10 seconds", R.drawable.bedside_back10).build()
      )
      .addCustomAction(
        PlaybackStateCompat.CustomAction.Builder(CUSTOM_FWD, "Forward 10 seconds", R.drawable.bedside_fwd10).build()
      )
      .build()
    s.setPlaybackState(state)

    if (serviceRunning) {
      try {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildNotification(ctx))
      } catch (e: Exception) {
        Log.w(TAG, "couldn't update the notification", e)
      }
    }
  }

  private val callback = object : MediaSessionCompat.Callback() {
    override fun onPlay() = command("play")
    override fun onPause() = command("pause")
    override fun onSkipToNext() = command("next")
    override fun onSkipToPrevious() = command("prev")
    override fun onFastForward() = command("skip_fwd")
    override fun onRewind() = command("skip_back")
    override fun onSeekTo(pos: Long) = command("seek_to", pos.toDouble())
    override fun onCustomAction(action: String?, extras: Bundle?) {
      when (action) {
        CUSTOM_BACK -> command("skip_back")
        CUSTOM_FWD -> command("skip_fwd")
      }
    }
  }

  private val volumeProvider = object : VolumeProviderCompat(VolumeProviderCompat.VOLUME_CONTROL_RELATIVE, 100, 50) {
    override fun onAdjustVolume(direction: Int) {
      when {
        direction > 0 -> onVolume?.invoke("up")
        direction < 0 -> onVolume?.invoke("down")
      }
    }
  }

  // MARK: Notification

  internal fun buildNotification(context: Context): Notification {
    val ctx = context.applicationContext
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(CHANNEL) == null) {
        val channel = NotificationChannel(CHANNEL, "Now playing", NotificationManager.IMPORTANCE_LOW)
        channel.setShowBadge(false)
        nm.createNotificationChannel(channel)
      }
    }
    val i = info
    val playing = i?.playing == true
    val style = MediaStyle().setShowActionsInCompactView(0, 1, 2)
    session?.let { style.setMediaSession(it.sessionToken) }
    return NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(R.drawable.bedside_notification)
      .setContentTitle(i?.title?.takeIf { it.isNotEmpty() } ?: "Bedside")
      .setContentText(i?.subtitle)
      .setLargeIcon(artwork)
      .setContentIntent(launchIntent(ctx))
      .setOngoing(true)
      .setShowWhen(false)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
      .addAction(R.drawable.bedside_back10, "Back 10 seconds", serviceIntent(ctx, ACTION_BACK, 1))
      .addAction(
        if (playing) R.drawable.bedside_pause else R.drawable.bedside_play,
        if (playing) "Pause" else "Play",
        serviceIntent(ctx, ACTION_TOGGLE, 2)
      )
      .addAction(R.drawable.bedside_fwd10, "Forward 10 seconds", serviceIntent(ctx, ACTION_FWD, 3))
      .setStyle(style)
      .build()
  }

  private fun serviceIntent(ctx: Context, action: String, requestCode: Int): PendingIntent {
    val intent = Intent(ctx, BedsideMediaService::class.java).setAction(action)
    return PendingIntent.getService(
      ctx, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun launchIntent(ctx: Context): PendingIntent? {
    val intent = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      ctx, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  // MARK: Artwork

  /** http(s) or data: URL → bitmap no larger than 512 px, off the main thread. */
  private fun loadArtwork(ctx: Context, key: String) {
    io.execute {
      val bitmap = try {
        decode(key)?.let { scaleDown(it) }
      } catch (e: Exception) {
        Log.w(TAG, "couldn't load artwork", e)
        null
      }
      main.post {
        if (artworkKey == key && bitmap != null) {
          artwork = bitmap
          publish(ctx)
        }
      }
    }
  }

  private fun decode(key: String): Bitmap? {
    if (key.startsWith("data:")) {
      val comma = key.indexOf(',')
      if (comma < 0) return null
      val meta = key.substring(0, comma)
      val payload = key.substring(comma + 1)
      val bytes = if (meta.endsWith(";base64")) {
        Base64.decode(payload, Base64.DEFAULT)
      } else {
        URLDecoder.decode(payload, "UTF-8").toByteArray()
      }
      return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    }
    val connection = URL(key).openConnection() as HttpURLConnection
    connection.connectTimeout = 8000
    connection.readTimeout = 8000
    return try {
      connection.inputStream.use { BitmapFactory.decodeStream(it) }
    } finally {
      connection.disconnect()
    }
  }

  private fun scaleDown(bitmap: Bitmap): Bitmap {
    val largest = maxOf(bitmap.width, bitmap.height)
    if (largest <= ARTWORK_MAX_PX) return bitmap
    val scale = ARTWORK_MAX_PX.toFloat() / largest
    return Bitmap.createScaledBitmap(
      bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true
    )
  }
}
