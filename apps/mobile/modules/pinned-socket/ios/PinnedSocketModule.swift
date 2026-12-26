// A WebSocket over TLS that trusts exactly one certificate: the agent's
// self-signed one, by the SHA-256 fingerprint from the pairing QR code.
// An empty fingerprint trusts whatever certificate the server shows (first
// pairing from Bonjour); onOpen always reports the SHA-256 of the leaf seen.
// React Native's built-in WebSocket can't pin a certificate, so this does.

import CryptoKit
import ExpoModulesCore
import Foundation

public final class PinnedSocketModule: Module {
  private var socket: PinnedSocket?

  public func definition() -> ModuleDefinition {
    Name("PinnedSocket")

    Events("onOpen", "onMessage", "onClose")

    Function("connect") { (url: String, fingerprint: String) in
      self.socket?.close()
      guard let target = URL(string: url) else {
        self.sendEvent("onClose", ["reason": "bad address"])
        return
      }
      let s = PinnedSocket(url: target, fingerprint: fingerprint.lowercased())
      s.onOpen = { [weak self] fp in self?.sendEvent("onOpen", ["fp": fp]) }
      s.onMessage = { [weak self] text in self?.sendEvent("onMessage", ["data": text]) }
      s.onClose = { [weak self] reason in self?.sendEvent("onClose", ["reason": reason]) }
      self.socket = s
      s.start()
    }

    Function("send") { (text: String) in
      self.socket?.send(text)
    }

    Function("close") {
      self.socket?.close()
      self.socket = nil
    }
  }
}

final class PinnedSocket: NSObject, URLSessionWebSocketDelegate {
  let url: URL
  let fingerprint: String
  var onOpen: ((String) -> Void)?
  var onMessage: ((String) -> Void)?
  var onClose: ((String) -> Void)?

  private var session: URLSession?
  private var task: URLSessionWebSocketTask?
  private let lock = NSLock()
  private var finished = false
  /// SHA-256 hex of the leaf certificate the server showed, set in the trust challenge.
  private var seenFingerprint = ""

  init(url: URL, fingerprint: String) {
    self.url = url
    self.fingerprint = fingerprint
  }

  func start() {
    let config = URLSessionConfiguration.ephemeral
    config.waitsForConnectivity = true
    let session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    self.session = session
    let task = session.webSocketTask(with: url)
    self.task = task
    task.resume()
    receive()
  }

  func send(_ text: String) {
    task?.send(.string(text)) { [weak self] error in
      if let error { self?.finish(error.localizedDescription) }
    }
  }

  /// Closed by us: no onClose event.
  func close() {
    lock.lock()
    finished = true
    lock.unlock()
    task?.cancel(with: .goingAway, reason: nil)
    session?.invalidateAndCancel()
  }

  private func receive() {
    task?.receive { [weak self] result in
      guard let self else { return }
      switch result {
      case .success(.string(let text)):
        self.onMessage?(text)
        self.receive()
      case .success:
        self.receive()
      case .failure(let error):
        self.finish(error.localizedDescription)
      }
    }
  }

  private func finish(_ reason: String) {
    lock.lock()
    let already = finished
    finished = true
    lock.unlock()
    if already { return }
    onClose?(reason)
    session?.invalidateAndCancel()
  }

  func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
    lock.lock()
    let fp = seenFingerprint
    lock.unlock()
    onOpen?(fp)
  }

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
  ) {
    finish("closed")
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    finish(error?.localizedDescription ?? "closed")
  }

  func urlSession(
    _ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
      let trust = challenge.protectionSpace.serverTrust,
      let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
      let leaf = chain.first
    else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }
    let der = SecCertificateCopyData(leaf) as Data
    let hex = SHA256.hash(data: der).map { String(format: "%02x", $0) }.joined()
    lock.lock()
    seenFingerprint = hex
    lock.unlock()
    // Empty fingerprint: trust on first use, the caller pins what onOpen reports.
    if fingerprint.isEmpty || hex == fingerprint {
      completionHandler(.useCredential, URLCredential(trust: trust))
    } else {
      completionHandler(.cancelAuthenticationChallenge, nil)
    }
  }
}
