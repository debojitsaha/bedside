// A WebSocket over TLS that trusts exactly one certificate: the agent's
// self-signed one, by the SHA-256 fingerprint from the pairing QR code.
// An empty fingerprint trusts whatever certificate the server shows (first
// pairing from Bonjour); onOpen always reports the SHA-256 of the leaf seen.
// Android side of modules/pinned-socket; same events as the Swift side.

package expo.modules.pinnedsocket

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

class PinnedSocketModule : Module() {
  private var socket: WebSocket? = null
  private var client: OkHttpClient? = null
  /** Bumped on every connect, so events from an older socket are ignored. */
  @Volatile private var generation = 0

  override fun definition() = ModuleDefinition {
    Name("PinnedSocket")

    Events("onOpen", "onMessage", "onClose")

    Function("connect") { url: String, fingerprint: String ->
      connect(url.replaceFirst("wss://", "https://"), fingerprint.lowercase())
    }

    Function("send") { text: String ->
      socket?.send(text)
    }

    Function("close") {
      generation += 1
      socket?.close(1001, null)
      socket = null
    }

    OnDestroy {
      generation += 1
      socket?.cancel()
      client?.dispatcher?.executorService?.shutdown()
    }
  }

  private fun connect(url: String, fingerprint: String) {
    generation += 1
    val mine = generation
    socket?.cancel()

    // SHA-256 hex of the leaf certificate the server showed.
    val seen = AtomicReference("")
    val trust = object : X509TrustManager {
      override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
        throw CertificateException("client certificates are not used")
      }

      override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
        val leaf = chain.firstOrNull() ?: throw CertificateException("no certificate")
        val hex = sha256Hex(leaf)
        seen.set(hex)
        // Empty fingerprint: trust on first use, the caller pins what onOpen reports.
        if (fingerprint.isNotEmpty() && hex != fingerprint) throw CertificateException("certificate doesn't match the paired computer")
      }

      override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
    }
    val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
    // The certificate is pinned, so the host name (an IP address) needn't match it.
    val http = OkHttpClient.Builder()
      .sslSocketFactory(tls.socketFactory, trust)
      .hostnameVerifier { _, _ -> true }
      .connectTimeout(10, TimeUnit.SECONDS)
      .readTimeout(0, TimeUnit.SECONDS)
      .build()
    client = http

    val request = try {
      Request.Builder().url(url).build()
    } catch (e: IllegalArgumentException) {
      sendEvent("onClose", mapOf("reason" to "bad address"))
      return
    }
    socket = http.newWebSocket(request, object : WebSocketListener() {
      override fun onOpen(webSocket: WebSocket, response: Response) {
        if (mine != generation) return
        val fp = seen.get().ifEmpty {
          (response.handshake?.peerCertificates?.firstOrNull() as? X509Certificate)?.let { sha256Hex(it) } ?: ""
        }
        sendEvent("onOpen", mapOf("fp" to fp))
      }

      override fun onMessage(webSocket: WebSocket, text: String) {
        if (mine == generation) sendEvent("onMessage", mapOf("data" to text))
      }

      override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
        if (mine == generation) sendEvent("onClose", mapOf("reason" to "closed"))
      }

      override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        if (mine == generation) sendEvent("onClose", mapOf("reason" to (t.message ?: "connection failed")))
      }
    })
  }
}

private fun sha256Hex(cert: X509Certificate): String =
  MessageDigest.getInstance("SHA-256").digest(cert.encoded).joinToString("") { "%02x".format(it) }
