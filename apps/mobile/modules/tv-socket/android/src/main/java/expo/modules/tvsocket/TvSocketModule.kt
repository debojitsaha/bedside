// A raw TLS socket for the Android TV Remote protocol (docs/TV.md): the phone's
// RSA key in the Android Keystore, its client certificate, and connections to a
// TV (pairing on 6467, remote on 6466) that present that certificate. The TV's
// certificate is self-signed, so there is no chain to check: an empty
// fingerprint accepts any (first pairing), otherwise only a leaf with that
// SHA-256. onOpen reports the leaf's DER so the app can pin it.
// Android side of modules/tv-socket; same functions and events as the Swift side.

package expo.modules.tvsocket

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.InetSocketAddress
import java.net.Socket
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.Principal
import java.security.PrivateKey
import java.security.Signature
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.interfaces.RSAPublicKey
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.KeyManager
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509ExtendedKeyManager
import javax.net.ssl.X509TrustManager
import kotlin.concurrent.thread

private const val ALIAS = "bedside-tv"

class TvSocketModule : Module() {
  private val sockets = ConcurrentHashMap<String, TvConnection>()

  override fun definition() = ModuleDefinition {
    Name("TvSocket")

    Events("onOpen", "onData", "onClose")

    AsyncFunction("publicKey") {
      privateKey()
      // The Keystore keeps the public key in a placeholder certificate.
      val key = keyStore().getCertificate(ALIAS).publicKey as RSAPublicKey
      mapOf("modulus" to base64(key.modulus.toByteArray()), "exponent" to base64(key.publicExponent.toByteArray()))
    }

    AsyncFunction("sign") { data: String ->
      val signature = Signature.getInstance("SHA256withRSA")
      signature.initSign(privateKey())
      signature.update(Base64.decode(data, Base64.DEFAULT))
      base64(signature.sign())
    }

    AsyncFunction("certificate") {
      savedCertificate()?.let { base64(it) }
    }

    AsyncFunction("saveCertificate") { der: String ->
      certificateFile().writeBytes(Base64.decode(der, Base64.DEFAULT))
    }

    Function("connect") { id: String, host: String, port: Int, fingerprint: String ->
      sockets.remove(id)?.close()
      val connection = TvConnection(id, host, port, fingerprint.lowercase())
      sockets[id] = connection
      connection.start()
    }

    Function("send") { id: String, data: String ->
      sockets[id]?.send(Base64.decode(data, Base64.DEFAULT))
    }

    Function("close") { id: String ->
      sockets.remove(id)?.close()
    }

    OnDestroy {
      sockets.values.forEach { it.close() }
      sockets.clear()
    }
  }

  /** The private key, made on first use. It never leaves the Keystore. */
  @Synchronized
  private fun privateKey(): PrivateKey {
    (keyStore().getKey(ALIAS, null) as? PrivateKey)?.let { return it }
    val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore")
    generator.initialize(
      // SHA-256 signs the certificate. TLS signs a digest it made (NONE with PKCS#1), and for
      // TLS 1.3's RSA-PSS it pads itself and asks for a raw RSA operation (decrypt, no padding).
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_DECRYPT)
        .setKeySize(2048)
        .setDigests(KeyProperties.DIGEST_NONE, KeyProperties.DIGEST_SHA256)
        .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .build()
    )
    return generator.generateKeyPair().private
  }

  private fun keyStore(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun certificateFile(): File {
    val context = appContext.reactContext ?: throw CodedException("the app isn't ready")
    return File(context.noBackupFilesDir, "tv-client-certificate.der")
  }

  private fun savedCertificate(): ByteArray? = certificateFile().takeIf { it.exists() }?.readBytes()

  /** TLS that presents the saved certificate with the Keystore key, and checks the TV's by fingerprint. */
  private fun tlsContext(fingerprint: String): SSLContext {
    val keys = savedCertificate()?.let { der ->
      val certificate = CertificateFactory.getInstance("X.509").generateCertificate(der.inputStream()) as X509Certificate
      arrayOf<KeyManager>(ClientKey(privateKey(), certificate))
    }
    return SSLContext.getInstance("TLS").apply { init(keys, arrayOf(PinnedTrust(fingerprint)), null) }
  }

  private inner class TvConnection(val id: String, val host: String, val port: Int, val fingerprint: String) {
    private val finished = AtomicBoolean(false)
    /** Connects, then writes in order: a send made before the connection is up waits for it. */
    private val writer = Executors.newSingleThreadExecutor()
    @Volatile private var socket: SSLSocket? = null

    fun start() = queue {
      val s = tlsContext(fingerprint).socketFactory.createSocket() as SSLSocket
      socket = s
      if (finished.get()) {
        s.close()
        return@queue
      }
      s.enabledProtocols = s.supportedProtocols.filter { it == "TLSv1.2" || it == "TLSv1.3" }.toTypedArray()
      s.connect(InetSocketAddress(host, port), 10_000)
      s.soTimeout = 10_000
      s.startHandshake()
      // The pairing connection sits idle while the user types the code: no read timeout.
      s.soTimeout = 0
      val leaf = s.session.peerCertificates.first().encoded
      if (!finished.get()) sendEvent("onOpen", mapOf("id" to id, "certificate" to base64(leaf)))
      thread(name = "bedside-tv-$id") { read(s) }
    }

    fun send(data: ByteArray) = queue {
      socket?.outputStream?.apply {
        write(data)
        flush()
      }
    }

    /** Closed by us: no onClose event. */
    fun close() {
      finished.set(true)
      shutdown()
    }

    private fun read(s: SSLSocket) {
      try {
        val input = s.inputStream
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val count = input.read(buffer)
          if (count < 0 || finished.get()) break
          sendEvent("onData", mapOf("id" to id, "data" to Base64.encodeToString(buffer, 0, count, Base64.NO_WRAP)))
        }
        finish("closed")
      } catch (e: Exception) {
        finish(e.message ?: "connection lost")
      }
    }

    /** Runs on the writer thread; any error ends the connection. */
    private fun queue(work: () -> Unit) {
      if (finished.get()) return
      try {
        writer.execute {
          try {
            work()
          } catch (e: Exception) {
            finish(e.message ?: "connection failed")
          }
        }
      } catch (e: RejectedExecutionException) {
        // Closed meanwhile.
      }
    }

    private fun finish(reason: String) {
      if (!finished.compareAndSet(false, true)) return
      sockets.remove(id, this)
      sendEvent("onClose", mapOf("id" to id, "reason" to reason))
      shutdown()
    }

    private fun shutdown() {
      try {
        socket?.close()
      } catch (e: Exception) {
        // Already closed.
      }
      writer.shutdown()
    }
  }
}

/** Presents the phone's certificate and its Keystore key whenever the TV asks for one. */
private class ClientKey(private val key: PrivateKey, private val certificate: X509Certificate) : X509ExtendedKeyManager() {
  override fun chooseClientAlias(keyType: Array<String>?, issuers: Array<Principal>?, socket: Socket?): String = ALIAS

  override fun getClientAliases(keyType: String?, issuers: Array<Principal>?): Array<String> = arrayOf(ALIAS)

  override fun getCertificateChain(alias: String?): Array<X509Certificate> = arrayOf(certificate)

  override fun getPrivateKey(alias: String?): PrivateKey = key

  override fun chooseServerAlias(keyType: String?, issuers: Array<Principal>?, socket: Socket?): String? = null

  override fun getServerAliases(keyType: String?, issuers: Array<Principal>?): Array<String>? = null
}

/** The TV's certificate is self-signed: no chain to check, only the pinned fingerprint once there is one. */
private class PinnedTrust(private val fingerprint: String) : X509TrustManager {
  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
    throw CertificateException("client certificates are not checked here")
  }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
    val leaf = chain.firstOrNull() ?: throw CertificateException("no certificate")
    // Empty fingerprint: first pairing, the caller pins what onOpen reports.
    if (fingerprint.isNotEmpty() && sha256Hex(leaf.encoded) != fingerprint) {
      throw CertificateException("certificate doesn't match the paired TV")
    }
  }

  override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
}

private fun base64(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)

private fun sha256Hex(der: ByteArray): String =
  MessageDigest.getInstance("SHA-256").digest(der).joinToString("") { "%02x".format(it) }
