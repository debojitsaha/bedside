//! MAC addresses for Wake-on-LAN: the phone wakes this computer by
//! broadcasting a magic packet with one of these.

use std::net::IpAddr;

/// The MAC of the interface that owns `ip` (the address the phone reached us
/// at), else of every interface that isn't loopback.
pub fn for_ip(ip: Option<IpAddr>) -> Vec<String> {
    let Ok(interfaces) = if_addrs::get_if_addrs() else { return Vec::new() };
    let mac_of = |name: &str| {
        mac_address::mac_address_by_name(name).ok().flatten().map(|m| m.bytes()).filter(|b| b.iter().any(|&x| x != 0))
    };
    if let Some(ip) = ip
        && let Some(mac) = interfaces.iter().find(|i| i.ip() == ip && !i.is_loopback()).and_then(|i| mac_of(&i.name))
    {
        return vec![format(mac)];
    }
    let mut out: Vec<String> = Vec::new();
    for i in interfaces.iter().filter(|i| !i.is_loopback()) {
        if let Some(mac) = mac_of(&i.name).map(format)
            && !out.contains(&mac)
        {
            out.push(mac);
        }
    }
    out
}

/// "aa:bb:cc:dd:ee:ff", the form the phone expects.
fn format(mac: [u8; 6]) -> String {
    mac.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(":")
}

#[cfg(test)]
mod tests {
    #[test]
    fn formats_lowercase_with_colons() {
        assert_eq!(super::format([0xAA, 0x0B, 0xcc, 0, 0xEE, 0xff]), "aa:0b:cc:00:ee:ff");
    }

    #[test]
    fn lists_something_without_panicking() {
        // Containers may have no hardware MAC; this only checks the lookups run.
        for mac in super::for_ip(None) {
            assert_eq!(mac.len(), 17);
        }
    }
}
