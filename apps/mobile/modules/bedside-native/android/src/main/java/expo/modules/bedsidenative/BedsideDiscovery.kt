// Finds Bedside agents on the Wi-Fi with NsdManager (`_bedside._tcp`, TXT keys
// fp, name, os). Before Android 14 NsdManager resolves one service at a time
// (a second resolve fails with FAILURE_ALREADY_ACTIVE), so found services wait
// in a queue and resolve one by one, with a watchdog in case a resolve never
// calls back. resolveService is deprecated on API 34 but still works there.
// A second instance finds Android TVs (`_androidtvremote2._tcp`, TXT key bt)
// and reports them under their own event names.
// All state is touched on the main thread only.

package expo.modules.bedsidenative

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.net.Inet4Address
import java.net.InetAddress

class BedsideDiscovery(
  context: Context,
  private val type: String = "_bedside._tcp",
  private val foundEvent: String = "onService",
  private val lostEvent: String = "onServiceLost",
  private val emit: (String, Map<String, Any?>) -> Unit
) {
  private val nsd = context.applicationContext.getSystemService(Context.NSD_SERVICE) as NsdManager
  private val main = Handler(Looper.getMainLooper())
  private var listener: NsdManager.DiscoveryListener? = null
  private val queue = ArrayDeque<NsdServiceInfo>()
  private var resolving = false
  private var resolveToken = 0

  fun start() {
    main.post {
      if (listener != null) return@post
      val l = object : NsdManager.DiscoveryListener {
        override fun onDiscoveryStarted(serviceType: String) {}

        override fun onDiscoveryStopped(serviceType: String) {}

        override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
          Log.w(TAG, "discovery failed: $errorCode")
          main.post { if (listener === this) listener = null }
        }

        override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}

        override fun onServiceFound(info: NsdServiceInfo) {
          main.post { enqueue(info) }
        }

        override fun onServiceLost(info: NsdServiceInfo) {
          main.post {
            queue.removeAll { it.serviceName == info.serviceName }
            emit(lostEvent, mapOf("name" to info.serviceName))
          }
        }
      }
      listener = l
      try {
        nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, l)
      } catch (e: Exception) {
        Log.w(TAG, "couldn't start discovery", e)
        listener = null
      }
    }
  }

  fun stop() {
    main.post {
      val l = listener ?: return@post
      listener = null
      queue.clear()
      try {
        nsd.stopServiceDiscovery(l)
      } catch (e: Exception) {
        Log.w(TAG, "couldn't stop discovery", e)
      }
    }
  }

  private fun enqueue(info: NsdServiceInfo) {
    queue.removeAll { it.serviceName == info.serviceName }
    queue.addLast(info)
    next()
  }

  @Suppress("DEPRECATION")
  private fun next() {
    if (resolving || listener == null) return
    val info = queue.removeFirstOrNull() ?: return
    resolving = true
    val token = ++resolveToken
    val done = { retry: NsdServiceInfo? ->
      if (token == resolveToken && resolving) {
        resolving = false
        if (retry != null) main.postDelayed({ if (listener != null) enqueue(retry) }, 300)
        next()
      }
    }
    // Watchdog: some devices never call back.
    main.postDelayed({ done(null) }, 6000)
    try {
      nsd.resolveService(info, object : NsdManager.ResolveListener {
        override fun onResolveFailed(failed: NsdServiceInfo, errorCode: Int) {
          main.post { done(if (errorCode == NsdManager.FAILURE_ALREADY_ACTIVE) info else null) }
        }

        override fun onServiceResolved(resolved: NsdServiceInfo) {
          main.post {
            if (token == resolveToken && listener != null) publish(resolved)
            done(null)
          }
        }
      })
    } catch (e: Exception) {
      Log.w(TAG, "couldn't resolve ${info.serviceName}", e)
      done(null)
    }
  }

  private fun publish(info: NsdServiceInfo) {
    val host = hostOf(info) ?: return
    val body = mutableMapOf<String, Any?>(
      "name" to info.serviceName,
      "host" to host,
      "port" to info.port,
    )
    val txt = info.attributes
    fun text(key: String): String? = txt[key]?.toString(Charsets.UTF_8)?.takeIf { it.isNotEmpty() }
    text("fp")?.let { body["fp"] = it.lowercase() }
    text("os")?.let { body["os"] = it }
    text("name")?.let { body["displayName"] = it }
    text("bt")?.let { body["bt"] = it.lowercase() }
    emit(foundEvent, body)
  }

  @Suppress("DEPRECATION")
  private fun hostOf(info: NsdServiceInfo): String? {
    val addresses: List<InetAddress> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      info.hostAddresses
    } else {
      listOfNotNull(info.host)
    }
    val pick = addresses.firstOrNull { it is Inet4Address && !it.isLinkLocalAddress }
      ?: addresses.firstOrNull { it is Inet4Address }
      ?: addresses.firstOrNull()
    return pick?.hostAddress?.substringBefore('%')
  }

  private companion object {
    const val TAG = "BedsideDiscovery"
  }
}
