// Wake-on-LAN: the magic packet (6 x FF, then the MAC 16 times) as UDP to
// ports 9 and 7.
//
// Limitation, iOS 14 and later: sending to a broadcast address needs the
// com.apple.developer.networking.multicast entitlement, which Apple grants on
// request and an unsigned / sideloaded build doesn't carry. Without it the
// limited broadcast 255.255.255.255 fails with "no route to host" (and Network
// framework doesn't do broadcast sends at all, so the NWConnection try below is
// expected to fail there). So this sends the same packet three ways and counts
// it sent if any one gets out:
//   1. NWConnection to 255.255.255.255 (works where Network framework allows it),
//   2. a BSD socket with SO_BROADCAST to 255.255.255.255,
//   3. a BSD socket with SO_BROADCAST to each Wi-Fi interface's directed
//      broadcast (e.g. 192.168.1.255, from getifaddrs address + netmask, /24 when
//      the netmask is missing), which some iOS versions let through without the
//      entitlement and most home routers forward on the LAN.
// If all of them fail, the promise rejects with a plain message.

import Darwin
import Foundation
import Network

enum BedsideWake {
  static let ports: [UInt16] = [9, 7]

  static func send(macs: [String], done: @escaping (String?) -> Void) {
    DispatchQueue.global(qos: .userInitiated).async {
      let packets = macs.compactMap(packet(for:))
      guard !packets.isEmpty else {
        done("no valid MAC address to wake")
        return
      }
      var sent = 0
      for p in packets {
        for port in ports where nwSend(p, host: "255.255.255.255", port: port) { sent += 1 }
      }
      let targets = ["255.255.255.255"] + directedBroadcasts()
      for p in packets {
        for host in targets {
          for port in ports where bsdSend(p, host: host, port: port) { sent += 1 }
        }
      }
      done(sent > 0 ? nil : "couldn't send the wake packet on this network")
    }
  }

  static func packet(for mac: String) -> Data? {
    let hex = Array(mac.filter { $0.isHexDigit })
    guard hex.count == 12 else { return nil }
    var bytes: [UInt8] = []
    for i in stride(from: 0, to: 12, by: 2) {
      guard let b = UInt8(String(hex[i...i + 1]), radix: 16) else { return nil }
      bytes.append(b)
    }
    var data = Data(repeating: 0xFF, count: 6)
    for _ in 0..<16 { data.append(contentsOf: bytes) }
    return data
  }

  /// One datagram through Network framework; waits at most 1 s.
  private static func nwSend(_ data: Data, host: String, port: UInt16) -> Bool {
    guard let nwPort = NWEndpoint.Port(rawValue: port) else { return false }
    let connection = NWConnection(host: NWEndpoint.Host(host), port: nwPort, using: .udp)
    let finished = DispatchSemaphore(value: 0)
    let lock = NSLock()
    var ok = false
    connection.stateUpdateHandler = { state in
      switch state {
      case .ready:
        connection.send(
          content: data,
          completion: .contentProcessed { error in
            lock.lock()
            ok = error == nil
            lock.unlock()
            finished.signal()
          })
      case .waiting, .failed, .cancelled:
        finished.signal()
      default:
        break
      }
    }
    connection.start(queue: DispatchQueue(label: "bedside.wake"))
    _ = finished.wait(timeout: .now() + 1)
    connection.cancel()
    connection.stateUpdateHandler = nil
    lock.lock()
    defer { lock.unlock() }
    return ok
  }

  private static func bsdSend(_ data: Data, host: String, port: UInt16) -> Bool {
    let fd = Darwin.socket(AF_INET, SOCK_DGRAM, Int32(IPPROTO_UDP))
    guard fd >= 0 else { return false }
    defer { Darwin.close(fd) }
    var on: Int32 = 1
    _ = setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &on, socklen_t(MemoryLayout<Int32>.size))
    var addr = sockaddr_in()
    addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = port.bigEndian
    guard inet_pton(AF_INET, host, &addr.sin_addr) == 1 else { return false }
    let written = data.withUnsafeBytes { buf -> Int in
      withUnsafePointer(to: &addr) { ptr in
        ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sa in
          sendto(fd, buf.baseAddress, buf.count, 0, sa, socklen_t(MemoryLayout<sockaddr_in>.size))
        }
      }
    }
    return written == data.count
  }

  /// Directed broadcast address of each up IPv4 "en" interface (en0 is Wi-Fi).
  static func directedBroadcasts() -> [String] {
    var head: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&head) == 0, let first = head else { return [] }
    defer { freeifaddrs(head) }
    var result: [String] = []
    for ptr in sequence(first: first, next: { $0.pointee.ifa_next }) {
      let ifa = ptr.pointee
      let flags = Int32(bitPattern: ifa.ifa_flags)
      guard String(cString: ifa.ifa_name).hasPrefix("en"),
        flags & IFF_UP != 0, flags & IFF_LOOPBACK == 0,
        let sa = ifa.ifa_addr, sa.pointee.sa_family == sa_family_t(AF_INET)
      else { continue }
      let ip = sa.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr.s_addr }
      // s_addr is in network byte order; so is the mask.
      var mask = UInt32(0xFFFF_FF00).bigEndian
      if let nm = ifa.ifa_netmask, nm.pointee.sa_family == sa_family_t(AF_INET) {
        let m = nm.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr.s_addr }
        if m != 0 { mask = m }
      }
      var broadcast = in_addr(s_addr: (ip & mask) | ~mask)
      var buf = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      guard inet_ntop(AF_INET, &broadcast, &buf, socklen_t(INET_ADDRSTRLEN)) != nil else { continue }
      let text = String(cString: buf)
      if !text.hasPrefix("169.254."), !result.contains(text) { result.append(text) }
    }
    return result
  }
}
