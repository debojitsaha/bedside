// A raw TLS socket for the Android TV Remote protocol (docs/TV.md): the phone's
// RSA key in the Keychain, its client certificate, and connections to a TV
// (pairing on 6467, remote on 6466) that present that certificate. The TV's
// certificate is self-signed, so there is no chain to check: an empty
// fingerprint accepts any (first pairing), otherwise only a leaf with that
// SHA-256. onOpen reports the leaf's DER so the app can pin it.
// Bytes cross the bridge as base64; index.ts turns them into Uint8Array.

import CryptoKit
import ExpoModulesCore
import Foundation
import Network
import Security

public final class TvSocketModule: Module {
  /// Connections and their callbacks live on this queue, so `sockets` needs no lock.
  private let queue = DispatchQueue(label: "bedside.tv-socket")
  private var sockets: [String: TvConnection] = [:]

  public func definition() -> ModuleDefinition {
    Name("TvSocket")

    Events("onOpen", "onData", "onClose")

    AsyncFunction("publicKey") { () throws -> [String: String] in
      let privateKey = try TvKeys.privateKey()
      guard let key = SecKeyCopyPublicKey(privateKey),
        let der = SecKeyCopyExternalRepresentation(key, nil) as Data?
      else { throw failure("couldn't read the public key") }
      let (modulus, exponent) = rsaIntegers(der)
      return ["modulus": modulus.base64EncodedString(), "exponent": exponent.base64EncodedString()]
    }

    AsyncFunction("sign") { (data: String) throws -> String in
      guard let bytes = Data(base64Encoded: data) else { throw failure("bad data") }
      let privateKey = try TvKeys.privateKey()
      var error: Unmanaged<CFError>?
      guard let signature = SecKeyCreateSignature(privateKey, .rsaSignatureMessagePKCS1v15SHA256, bytes as CFData, &error)
      else { throw failure(describe(error)) }
      return (signature as Data).base64EncodedString()
    }

    AsyncFunction("certificate") { () -> String? in
      TvKeys.certificate()?.base64EncodedString()
    }

    AsyncFunction("saveCertificate") { (der: String) throws in
      guard let bytes = Data(base64Encoded: der) else { throw failure("bad certificate") }
      try TvKeys.saveCertificate(bytes)
    }

    Function("connect") { (id: String, host: String, port: Int, fingerprint: String) in
      self.queue.async {
        self.sockets.removeValue(forKey: id)?.close()
        guard (1...65535).contains(port), let nwPort = NWEndpoint.Port(rawValue: UInt16(port)) else {
          self.sendEvent("onClose", ["id": id, "reason": "bad address"])
          return
        }
        let s = TvConnection(
          host: host, port: nwPort, fingerprint: fingerprint.lowercased(), identity: TvKeys.identity(),
          queue: self.queue)
        s.onOpen = { [weak self] der in
          self?.sendEvent("onOpen", ["id": id, "certificate": der.base64EncodedString()])
        }
        s.onData = { [weak self] data in
          self?.sendEvent("onData", ["id": id, "data": data.base64EncodedString()])
        }
        s.onClose = { [weak self, weak s] reason in
          guard let self else { return }
          if self.sockets[id] === s { self.sockets.removeValue(forKey: id) }
          self.sendEvent("onClose", ["id": id, "reason": reason])
        }
        self.sockets[id] = s
        s.start()
      }
    }

    Function("send") { (id: String, data: String) in
      guard let bytes = Data(base64Encoded: data) else { return }
      self.queue.async { self.sockets[id]?.send(bytes) }
    }

    Function("close") { (id: String) in
      self.queue.async { self.sockets.removeValue(forKey: id)?.close() }
    }

    OnDestroy {
      self.queue.async {
        self.sockets.values.forEach { $0.close() }
        self.sockets.removeAll()
      }
    }
  }
}

/// The TV's leaf certificate, written by the TLS verify block and read once the connection is ready.
private final class PeerCertificate {
  var der = Data()
}

final class TvConnection {
  var onOpen: ((Data) -> Void)?
  var onData: ((Data) -> Void)?
  var onClose: ((String) -> Void)?

  private let connection: NWConnection
  private let queue: DispatchQueue
  private let peer: PeerCertificate
  private var finished = false

  init(host: String, port: NWEndpoint.Port, fingerprint: String, identity: SecIdentity?, queue: DispatchQueue) {
    self.queue = queue
    let tls = NWProtocolTLS.Options()
    let options = tls.securityProtocolOptions
    sec_protocol_options_set_min_tls_protocol_version(options, .TLSv12)
    if let identity, let local = sec_identity_create(identity) {
      sec_protocol_options_set_local_identity(options, local)
    }
    let peer = PeerCertificate()
    self.peer = peer
    sec_protocol_options_set_verify_block(
      options,
      { _, trust, complete in
        let chain = SecTrustCopyCertificateChain(sec_trust_copy_ref(trust).takeRetainedValue()) as? [SecCertificate]
        guard let leaf = chain?.first else {
          complete(false)
          return
        }
        let der = SecCertificateCopyData(leaf) as Data
        peer.der = der
        // Empty fingerprint: first pairing, the caller pins what onOpen reports.
        complete(fingerprint.isEmpty || sha256Hex(der) == fingerprint)
      }, queue)
    let tcp = NWProtocolTCP.Options()
    tcp.connectionTimeout = 10
    connection = NWConnection(
      host: NWEndpoint.Host(host), port: port, using: NWParameters(tls: tls, tcp: tcp))
  }

  func start() {
    connection.stateUpdateHandler = { [weak self] state in
      guard let self, !self.finished else { return }
      switch state {
      case .ready:
        self.onOpen?(self.peer.der)
        self.receive()
      case .waiting(let error), .failed(let error):
        self.finish(error.localizedDescription)
      case .cancelled:
        self.finish("closed")
      default:
        break
      }
    }
    connection.start(queue: queue)
  }

  func send(_ data: Data) {
    connection.send(
      content: data,
      completion: .contentProcessed { [weak self] error in
        if let error { self?.finish(error.localizedDescription) }
      })
  }

  /// Closed by us: no onClose event.
  func close() {
    finished = true
    connection.cancel()
  }

  private func receive() {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
      guard let self, !self.finished else { return }
      if let data, !data.isEmpty { self.onData?(data) }
      if let error {
        self.finish(error.localizedDescription)
      } else if isComplete {
        self.finish("closed")
      } else {
        self.receive()
      }
    }
  }

  private func finish(_ reason: String) {
    if finished { return }
    finished = true
    onClose?(reason)
    connection.cancel()
  }
}

/// The phone's RSA key and client certificate, kept in the Keychain. The Keychain
/// pairs them into the SecIdentity that TLS presents.
enum TvKeys {
  private static let tag = Data("com.debojitsaha.bedside.tv".utf8)
  private static let label = "Bedside TV remote"
  private static let lock = NSLock()

  /// The private key, made on first use. It stays in the Keychain.
  static func privateKey() throws -> SecKey {
    lock.lock()
    defer { lock.unlock() }
    let query: [CFString: Any] = [
      kSecClass: kSecClassKey,
      kSecAttrKeyType: kSecAttrKeyTypeRSA,
      kSecAttrKeyClass: kSecAttrKeyClassPrivate,
      kSecAttrApplicationTag: tag,
      kSecReturnRef: true,
    ]
    var item: CFTypeRef?
    if SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let item {
      return item as! SecKey
    }
    let attributes: [CFString: Any] = [
      kSecAttrKeyType: kSecAttrKeyTypeRSA,
      kSecAttrKeySizeInBits: 2048,
      kSecPrivateKeyAttrs: [
        kSecAttrIsPermanent: true,
        kSecAttrApplicationTag: tag,
        kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
      ] as [CFString: Any],
    ]
    var error: Unmanaged<CFError>?
    guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
      throw failure(describe(error))
    }
    return key
  }

  static func certificate() -> Data? {
    let query: [CFString: Any] = [
      kSecClass: kSecClassCertificate,
      kSecAttrLabel: label,
      kSecReturnData: true,
    ]
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess else { return nil }
    return item as? Data
  }

  static func saveCertificate(_ der: Data) throws {
    guard let certificate = SecCertificateCreateWithData(nil, der as CFData) else {
      throw failure("not a certificate")
    }
    let old: [CFString: Any] = [kSecClass: kSecClassCertificate, kSecAttrLabel: label]
    SecItemDelete(old as CFDictionary)
    let item: [CFString: Any] = [
      kSecClass: kSecClassCertificate,
      kSecValueRef: certificate,
      kSecAttrLabel: label,
      kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    let status = SecItemAdd(item as CFDictionary, nil)
    guard status == errSecSuccess else { throw failure("couldn't save the certificate (\(status))") }
  }

  /// The saved certificate with its private key, or nil before the certificate is saved.
  static func identity() -> SecIdentity? {
    guard let saved = certificate() else { return nil }
    let query: [CFString: Any] = [
      kSecClass: kSecClassIdentity,
      kSecMatchLimit: kSecMatchLimitAll,
      kSecReturnRef: true,
    ]
    var items: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &items) == errSecSuccess,
      let identities = items as? [SecIdentity]
    else { return nil }
    return identities.first { identity in
      var certificate: SecCertificate?
      guard SecIdentityCopyCertificate(identity, &certificate) == errSecSuccess, let certificate else { return false }
      return SecCertificateCopyData(certificate) as Data == saved
    }
  }
}

/// Modulus and exponent of a PKCS#1 RSAPublicKey (SEQUENCE { INTEGER, INTEGER }), as
/// SecKeyCopyExternalRepresentation gives it. index.ts strips the leading zero.
private func rsaIntegers(_ der: Data) -> (Data, Data) {
  let bytes = [UInt8](der)
  var pos = 0
  // Skips a tag and its length; returns the length.
  func header() -> Int {
    pos += 1
    var length = Int(bytes[pos])
    pos += 1
    if length & 0x80 != 0 {
      let count = length & 0x7f
      length = 0
      for _ in 0..<count {
        length = length << 8 | Int(bytes[pos])
        pos += 1
      }
    }
    return length
  }
  _ = header()
  let modulusLength = header()
  let modulus = Data(bytes[pos..<pos + modulusLength])
  pos += modulusLength
  let exponentLength = header()
  return (modulus, Data(bytes[pos..<pos + exponentLength]))
}

private func sha256Hex(_ data: Data) -> String {
  SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}

private func describe(_ error: Unmanaged<CFError>?) -> String {
  guard let error else { return "key error" }
  return (error.takeRetainedValue() as Error).localizedDescription
}

private func failure(_ message: String) -> Exception {
  Exception(name: "TvSocketError", description: message)
}
