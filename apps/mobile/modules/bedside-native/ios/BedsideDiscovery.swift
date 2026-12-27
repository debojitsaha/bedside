// Finds Bedside agents on the Wi-Fi (`_bedside._tcp`, TXT keys fp, name, os).
// A second instance finds Android TVs (`_androidtvremote2._tcp`, TXT key bt)
// and reports them under their own event names.
//
// Browsing uses NWBrowser: it delivers the TXT record with each result and clean
// added / changed / removed updates. Resolving to host and port uses NetService
// on the main run loop, because it hands back the raw socket addresses (so an
// IPv4 address can be picked) and it opens no connection to the agent.
// Resolving with an NWConnection to the browse result instead would make a real
// TCP connection to the agent's WSS port every time the list refreshes (a stray
// half-open TLS connection on the agent), and its remoteEndpoint is often an
// IPv6 link-local address with a %scope that a wss:// URL can't carry.

import Foundation
import Network

final class BedsideDiscovery: NSObject, NetServiceDelegate {
  private let serviceType: String
  private let foundEvent: String
  private let lostEvent: String
  private let emit: (String, [String: Any?]) -> Void
  private let queue = DispatchQueue(label: "bedside.discovery")
  // On `queue`:
  private var browser: NWBrowser?
  private var wanted = false
  // On the main thread:
  private var pending: [String: Pending] = [:]

  private struct Pending {
    let service: NetService
    let txt: [String: String]
    /// Host name to use when no IPv4 address turns up before the resolve times out.
    var fallbackHost: String?
  }

  init(
    type: String = "_bedside._tcp", found: String = "onService", lost: String = "onServiceLost",
    emit: @escaping (String, [String: Any?]) -> Void
  ) {
    self.serviceType = type
    self.foundEvent = found
    self.lostEvent = lost
    self.emit = emit
    super.init()
  }

  func start() {
    queue.async {
      self.wanted = true
      self.startBrowser()
    }
  }

  func stop() {
    queue.async {
      self.wanted = false
      self.browser?.cancel()
      self.browser = nil
    }
    DispatchQueue.main.async {
      for p in self.pending.values { p.service.stop() }
      self.pending.removeAll()
    }
  }

  // MARK: Browse (on `queue`)

  private func startBrowser() {
    guard wanted, browser == nil else { return }
    let browser = NWBrowser(
      for: .bonjourWithTXTRecord(type: serviceType, domain: nil), using: NWParameters())
    browser.browseResultsChangedHandler = { [weak self] _, changes in
      self?.handle(changes)
    }
    browser.stateUpdateHandler = { [weak self] state in
      guard let self else { return }
      if case .failed = state {
        // Network changed or mDNS hiccup: start again shortly while still wanted.
        self.browser?.cancel()
        self.browser = nil
        self.queue.asyncAfter(deadline: .now() + 2) { self.startBrowser() }
      }
    }
    self.browser = browser
    browser.start(queue: queue)
  }

  private func handle(_ changes: Set<NWBrowser.Result.Change>) {
    for change in changes {
      switch change {
      case .added(let result):
        found(result)
      case .changed(old: _, new: let result, flags: _):
        found(result)
      case .removed(let result):
        if case let .service(name: name, type: _, domain: _, interface: _) = result.endpoint {
          DispatchQueue.main.async { self.lost(name) }
        }
      case .identical:
        break
      @unknown default:
        break
      }
    }
  }

  private func found(_ result: NWBrowser.Result) {
    guard case let .service(name: name, type: _, domain: domain, interface: _) = result.endpoint
    else { return }
    var txt: [String: String] = [:]
    if case let .bonjour(record) = result.metadata {
      txt = record.dictionary
    }
    DispatchQueue.main.async { self.resolve(name: name, domain: domain, txt: txt) }
  }

  // MARK: Resolve (main thread)

  private func resolve(name: String, domain: String, txt: [String: String]) {
    pending[name]?.service.stop()
    let service = NetService(
      domain: domain.isEmpty ? "local." : domain, type: serviceType + ".", name: name)
    service.delegate = self
    pending[name] = Pending(service: service, txt: txt, fallbackHost: nil)
    service.resolve(withTimeout: 5)
  }

  private func lost(_ name: String) {
    pending[name]?.service.stop()
    pending[name] = nil
    emit(lostEvent, ["name": name])
  }

  private func publish(_ p: Pending, host: String) {
    var body: [String: Any?] = [
      "name": p.service.name,
      "host": host,
      "port": p.service.port,
    ]
    if let fp = p.txt["fp"], !fp.isEmpty { body["fp"] = fp.lowercased() }
    if let os = p.txt["os"], !os.isEmpty { body["os"] = os }
    if let display = p.txt["name"], !display.isEmpty { body["displayName"] = display }
    if let bt = p.txt["bt"], !bt.isEmpty { body["bt"] = bt.lowercased() }
    emit(foundEvent, body)
  }

  func netServiceDidResolveAddress(_ sender: NetService) {
    guard var p = pending[sender.name], p.service === sender else { return }
    if let ip = (sender.addresses ?? []).lazy.compactMap(Self.ipv4).first {
      pending[sender.name] = nil
      sender.stop()
      publish(p, host: ip)
    } else if let hostName = sender.hostName {
      // Only IPv6 so far: keep waiting for IPv4, remember the .local name.
      p.fallbackHost = hostName.hasSuffix(".") ? String(hostName.dropLast()) : hostName
      pending[sender.name] = p
    }
  }

  func netService(_ sender: NetService, didNotResolve errorDict: [String: NSNumber]) {
    guard let p = pending[sender.name], p.service === sender else { return }
    pending[sender.name] = nil
    if let host = p.fallbackHost { publish(p, host: host) }
  }

  func netServiceDidStop(_ sender: NetService) {
    // Resolve timed out after only IPv6 addresses: use the .local host name.
    guard let p = pending[sender.name], p.service === sender else { return }
    pending[sender.name] = nil
    if let host = p.fallbackHost { publish(p, host: host) }
  }

  private static func ipv4(_ data: Data) -> String? {
    data.withUnsafeBytes { raw -> String? in
      guard raw.count >= MemoryLayout<sockaddr_in>.size else { return nil }
      let sa = raw.loadUnaligned(as: sockaddr_in.self)
      guard sa.sin_family == sa_family_t(AF_INET) else { return nil }
      var addr = sa.sin_addr
      var buf = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      guard inet_ntop(AF_INET, &addr, &buf, socklen_t(INET_ADDRSTRLEN)) != nil else { return nil }
      let ip = String(cString: buf)
      return ip.hasPrefix("169.254.") ? nil : ip
    }
  }
}
