// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside: media state
// is pushed to phones and media commands are routed to the hub; the video,
// audio and files channels are gone.

//! The network side of the agent: Bonjour advertising and the control
//! channel (pairing, input, media). Reports what happens through
//! `HostEvent`s so either the tray UI or the terminal can show it.

use std::fmt;
use std::net::SocketAddr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use futures_util::{SinkExt, StreamExt};
use mdns_sd::{IfKind, ServiceDaemon, ServiceInfo};
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::net::TcpListener;
use tokio_tungstenite::tungstenite::Message;

use crate::identity::Identity;
use crate::input::{self, InputTx};
use crate::media::Media;
use crate::pairing::Pairing;
use crate::protocol::{ClientMsg, HostMsg, MediaAction, PROTOCOL_VERSION};

pub const SERVICE_TYPE: &str = "_bedside._tcp.local.";
const DEFAULT_PORT: u16 = 47900;

#[derive(Debug, Clone)]
pub enum HostEvent {
    Listening,
    Connected(String),
    Disconnected(String),
    Extension(bool),
    Failed(String),
}

impl fmt::Display for HostEvent {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            HostEvent::Listening => write!(f, "listening for phones"),
            HostEvent::Connected(d) => write!(f, "{d} connected"),
            HostEvent::Disconnected(d) => write!(f, "{d} disconnected"),
            HostEvent::Extension(true) => write!(f, "browser extension connected"),
            HostEvent::Extension(false) => write!(f, "browser extension disconnected"),
            HostEvent::Failed(e) => write!(f, "error: {e}"),
        }
    }
}

pub type Events = Arc<dyn Fn(HostEvent) + Send + Sync>;

/// Everything the server needs, shared by the tray and connection tasks.
pub struct Host {
    pub name: String,
    pub port: u16,
    pub pairing: Pairing,
    pub identity: Identity,
    pub media: Arc<Media>,
    input: InputTx,
    mdns: Mutex<Option<ServiceDaemon>>,
    /// Devices connected right now (see `admit`).
    controls: Mutex<Vec<Control>>,
}

/// Phones that may be connected at once (say, yours and your partner's).
const MAX_CONTROLS: usize = 4;
/// Clients ping every 5 s; this much silence means the device is gone (off
/// Wi-Fi, asleep) without having said goodbye.
const SILENCE: std::time::Duration = std::time::Duration::from_secs(20);

struct Control {
    id: u64,
    device: String,
    /// Tells that connection to close.
    kick: Arc<tokio::sync::Notify>,
}

impl Host {
    pub fn new() -> anyhow::Result<Self> {
        let port = std::env::var("BEDSIDE_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(DEFAULT_PORT);
        Ok(Self {
            name: display_name(),
            port,
            pairing: Pairing::load(),
            identity: Identity::load_or_create()?,
            media: Media::start(),
            input: input::spawn()?,
            mdns: Mutex::new(None),
            controls: Mutex::new(Vec::new()),
        })
    }

    /// Lets `device` connect: its own older connection (one that dropped
    /// without a goodbye) makes way, and otherwise it's refused if
    /// `MAX_CONTROLS` others are connected.
    fn admit(&self, device: &str) -> Option<(u64, Arc<tokio::sync::Notify>)> {
        static NEXT_CONNECTION: AtomicU64 = AtomicU64::new(1);
        let mut controls = self.controls.lock().unwrap();
        controls.retain(|c| {
            let same = c.device == device;
            if same {
                c.kick.notify_one();
            }
            !same
        });
        if controls.len() >= MAX_CONTROLS {
            return None;
        }
        let id = NEXT_CONNECTION.fetch_add(1, Ordering::Relaxed);
        let kick = Arc::new(tokio::sync::Notify::new());
        controls.push(Control { id, device: device.to_string(), kick: kick.clone() });
        Some((id, kick))
    }

    fn release(&self, id: u64) {
        self.controls.lock().unwrap().retain(|c| c.id != id);
    }

    /// The link the phone's camera opens to pair: bedside://pair?...
    pub fn pairing_url(&self) -> Option<String> {
        let ip = lan_ip()?;
        Some(format!(
            "bedside://pair?addr={ip}:{}&name={}&pin={}&fp={}",
            self.port,
            urlencoding::encode(&self.name),
            self.pairing.pin,
            self.identity.fingerprint
        ))
    }

    /// Withdraw the Bonjour ad so phones don't list a ghost computer.
    pub fn shutdown(&self) {
        if let Some(mdns) = self.mdns.lock().unwrap().take()
            && let Ok(rx) = mdns.shutdown()
        {
            let _ = rx.recv_timeout(std::time::Duration::from_secs(1));
        }
    }
}

/// Accept connections until the process exits. Also runs the local bridge
/// the browser extension talks to.
pub async fn run(host: Arc<Host>, events: Events) {
    tokio::spawn(crate::bridge::run(host.media.clone(), events.clone()));
    let listener = listen(host.port, &events).await;
    match advertise(&host.name, host.port, &host.identity.fingerprint) {
        Ok(mdns) => *host.mdns.lock().unwrap() = Some(mdns),
        Err(e) => events(HostEvent::Failed(format!("can't advertise on the network: {e}"))),
    }
    events(HostEvent::Listening);
    loop {
        let (stream, addr) = match listener.accept().await {
            Ok(accepted) => accepted,
            Err(e) => {
                eprintln!("accept failed: {e}");
                continue;
            }
        };
        let (host, events) = (host.clone(), events.clone());
        tokio::spawn(async move {
            let _ = stream.set_nodelay(true);
            // Plain TCP probes (the phone resolving our address) never finish a handshake.
            let Ok(stream) = host.identity.acceptor.accept(stream).await else { return };
            if let Err(e) = serve(stream, addr, &host, &events).await {
                eprintln!("{addr}: {e}");
            }
        });
    }
}

/// Binds our port, retrying while something else holds it (often another
/// copy of the agent that's about to quit).
async fn listen(port: u16, events: &Events) -> TcpListener {
    let mut reported = None;
    loop {
        match TcpListener::bind(("0.0.0.0", port)).await {
            Ok(l) => return l,
            Err(e) => {
                let msg = if e.kind() == std::io::ErrorKind::AddrInUse {
                    format!("Port {port} is in use (is bedside already running?), retrying…")
                } else {
                    format!("can't listen on port {port}: {e}, retrying…")
                };
                if reported.as_ref() != Some(&msg) {
                    events(HostEvent::Failed(msg.clone()));
                    reported = Some(msg);
                }
                tokio::time::sleep(std::time::Duration::from_secs(2)).await;
            }
        }
    }
}

/// The address other devices on the LAN can reach us at. Connecting a UDP
/// socket sends nothing; it just makes the OS pick the outbound interface.
pub fn lan_ip() -> Option<std::net::IpAddr> {
    let socket = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:9").ok()?;
    Some(socket.local_addr().ok()?.ip())
}

/// Friendly machine name: the macOS Computer Name, else the short hostname.
fn display_name() -> String {
    #[cfg(target_os = "macos")]
    if let Ok(out) = std::process::Command::new("scutil").args(["--get", "ComputerName"]).output() {
        let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if out.status.success() && !name.is_empty() {
            return name;
        }
    }
    let host = hostname::get().map(|h| h.to_string_lossy().into_owned()).unwrap_or_default();
    match host.split('.').next() {
        Some(h) if !h.is_empty() => h.to_string(),
        _ => "Computer".to_string(),
    }
}

fn advertise(host_name: &str, port: u16, fingerprint: &str) -> anyhow::Result<ServiceDaemon> {
    let mdns = ServiceDaemon::new()?;
    let lan = lan_ip();
    // A computer on Ethernet and Wi-Fi at once hears its own announcement on
    // the other interface, takes it for a rival, and renames itself "Name (2)".
    // Advertising on the one interface we'd hand out as `ip` avoids that.
    if let Some(ip) = lan {
        mdns.disable_interface(IfKind::All)?;
        mdns.enable_interface(IfKind::Addr(ip))?;
    }
    // mDNS host labels can't contain dots or spaces.
    let label: String = host_name.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    let ip = lan.map(|ip| ip.to_string()).unwrap_or_default();
    let port_s = port.to_string();
    let v = PROTOCOL_VERSION.to_string();
    let info = ServiceInfo::new(
        SERVICE_TYPE,
        host_name,
        &format!("{label}.local."),
        "",
        port,
        &[
            ("os", std::env::consts::OS),
            ("v", v.as_str()),
            ("ip", ip.as_str()),
            ("port", port_s.as_str()),
            ("fp", fingerprint),
        ][..],
    )?
    .enable_addr_auto();
    mdns.register(info)?;
    Ok(mdns)
}

async fn serve<S>(stream: S, addr: SocketAddr, host: &Host, events: &Events) -> anyhow::Result<()>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let Ok(ws) = tokio_tungstenite::accept_async(stream).await else { return Ok(()) };
    let (mut tx, mut rx) = ws.split();

    // Handshake: the first frame must be a valid hello.
    let (device, conn, kick) = match next_msg(&mut rx).await? {
        Some(ClientMsg::Hello { name, pin, token, .. }) => {
            match host.pairing.authorize(&name, pin.as_deref(), token.as_deref()) {
                Ok(token) => {
                    let Some((conn, kick)) = host.admit(&name) else {
                        let msg = "Too many phones are connected to this computer. Disconnect one, then try again.";
                        tx.send(text(&HostMsg::Error { msg: msg.into(), code: Some("busy") })).await?;
                        return Ok(());
                    };
                    tx.send(text(&HostMsg::Welcome {
                        token,
                        host: host.name.clone(),
                        os: std::env::consts::OS,
                        v: PROTOCOL_VERSION,
                    }))
                    .await?;
                    (name, conn, kick)
                }
                Err(msg) => {
                    tx.send(text(&HostMsg::Error { msg: msg.into(), code: None })).await?;
                    return Ok(());
                }
            }
        }
        _ => return Ok(()),
    };

    eprintln!("{device} connected from {addr}");
    events(HostEvent::Connected(device.clone()));
    let result = tokio::select! {
        r = control_loop(&mut tx, &mut rx, host) => r,
        // The same device connected again; this one is a leftover.
        _ = kick.notified() => Ok(()),
    };
    host.release(conn);
    events(HostEvent::Disconnected(device));
    result
}

fn text(m: &HostMsg) -> Message {
    Message::Text(serde_json::to_string(m).unwrap().into())
}

async fn control_loop<Tx, Rx>(tx: &mut Tx, rx: &mut Rx, host: &Host) -> anyhow::Result<()>
where
    Tx: SinkExt<Message, Error = tokio_tungstenite::tungstenite::Error> + Unpin,
    Rx: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    let mut state = host.media.subscribe();
    let sessions = state.borrow_and_update().clone();
    tx.send(text(&HostMsg::State { sessions })).await?;
    let mut deadline = tokio::time::Instant::now() + SILENCE;
    loop {
        tokio::select! {
            changed = state.changed() => {
                if changed.is_err() { break }
                let sessions = state.borrow_and_update().clone();
                tx.send(text(&HostMsg::State { sessions })).await?;
            }
            msg = next_msg(rx) => {
                deadline = tokio::time::Instant::now() + SILENCE;
                let Some(msg) = msg? else { break };
                match msg {
                    ClientMsg::Ping => tx.send(text(&HostMsg::Pong)).await?,
                    ClientMsg::Hello { .. } => {}
                    ClientMsg::Media { session, action: MediaAction::Fullscreen, .. } => {
                        match host.media.bring_forward(&session) {
                            Ok(target) => {
                                let press = crate::front::prepare(&target);
                                // Give the browser or app a moment to come to the front.
                                tokio::time::sleep(std::time::Duration::from_millis(350)).await;
                                host.input.send(press)?;
                            }
                            Err(e) => {
                                tx.send(text(&HostMsg::Error { msg: e.to_string(), code: Some("media") })).await?;
                            }
                        }
                    }
                    ClientMsg::Media { session, action, pos_ms, delta_ms } => {
                        if let Err(e) = host.media.command(&session, action, pos_ms, delta_ms) {
                            tx.send(text(&HostMsg::Error { msg: e.to_string(), code: Some("media") })).await?;
                        }
                    }
                    other => host.input.send(other)?,
                }
            }
            _ = tokio::time::sleep_until(deadline) => {
                anyhow::bail!("no word from the device for {} s", SILENCE.as_secs());
            }
        }
    }
    Ok(())
}

async fn next_msg<S>(rx: &mut S) -> anyhow::Result<Option<ClientMsg>>
where
    S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    use tokio_tungstenite::tungstenite::{Error, error::ProtocolError};
    while let Some(frame) = rx.next().await {
        let frame = match frame {
            // Phones drop off Wi-Fi or get backgrounded; that's a normal goodbye.
            Err(Error::ConnectionClosed | Error::Protocol(ProtocolError::ResetWithoutClosingHandshake)) => {
                return Ok(None);
            }
            other => other?,
        };
        match frame {
            Message::Text(t) => match serde_json::from_str(t.as_str()) {
                Ok(m) => return Ok(Some(m)),
                Err(e) => eprintln!("bad message {t}: {e}"),
            },
            Message::Close(_) => return Ok(None),
            _ => {}
        }
    }
    Ok(None)
}
