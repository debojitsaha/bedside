// Wake-on-LAN: the magic packet (6 x FF, then the MAC 16 times) as UDP
// broadcast to ports 9 and 7, to 255.255.255.255 and to each interface's
// directed broadcast (e.g. 192.168.1.255), since some routers drop one or the other.

package expo.modules.bedsidenative

import expo.modules.kotlin.exception.CodedException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.NetworkInterface

object BedsideWake {
  private val ports = intArrayOf(9, 7)

  fun send(macs: List<String>) {
    val packets = macs.mapNotNull { packet(it) }
    if (packets.isEmpty()) throw CodedException("ERR_WAKE", "no valid MAC address to wake", null)

    val targets = linkedSetOf<InetAddress>(InetAddress.getByName("255.255.255.255"))
    try {
      NetworkInterface.getNetworkInterfaces()?.toList()?.forEach { ni ->
        if (ni.isUp && !ni.isLoopback) {
          ni.interfaceAddresses.forEach { ia -> ia.broadcast?.let { targets.add(it) } }
        }
      }
    } catch (e: Exception) {
      // Interface listing failed: the limited broadcast alone still goes out.
    }

    var sent = 0
    DatagramSocket().use { socket ->
      socket.broadcast = true
      for (p in packets) for (target in targets) for (port in ports) {
        try {
          socket.send(DatagramPacket(p, p.size, target, port))
          sent++
        } catch (e: Exception) {
          // Try the next address.
        }
      }
    }
    if (sent == 0) throw CodedException("ERR_WAKE", "couldn't send the wake packet on this network", null)
  }

  fun packet(mac: String): ByteArray? {
    val hex = mac.filter { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }
    if (hex.length != 12) return null
    val bytes = ByteArray(6) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    val out = ByteArray(6 + 16 * 6) { 0xFF.toByte() }
    for (i in 0 until 16) bytes.copyInto(out, 6 + i * 6)
    return out
  }
}
