// Foreground service that keeps Bedside's media session alive with the screen
// off and shows its MediaStyle notification. The notification's buttons come
// back here as intents and go to JS as onRemoteCommand.

package expo.modules.bedsidenative

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat

class BedsideMediaService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      BedsideMedia.ACTION_TOGGLE -> BedsideMedia.command("toggle")
      BedsideMedia.ACTION_BACK -> BedsideMedia.command("skip_back")
      BedsideMedia.ACTION_FWD -> BedsideMedia.command("skip_fwd")
    }
    // Always go foreground first: a service started with startForegroundService
    // must call startForeground even when it is about to stop.
    try {
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      } else {
        0
      }
      ServiceCompat.startForeground(this, BedsideMedia.NOTIFICATION_ID, BedsideMedia.buildNotification(this), type)
      BedsideMedia.serviceRunning = true
    } catch (e: Exception) {
      Log.w("BedsideMedia", "couldn't go foreground", e)
      stopSelf()
      return START_NOT_STICKY
    }
    if (!BedsideMedia.active) stopSelf()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    BedsideMedia.serviceRunning = false
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
