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
use tokio::sync::mpsc;
use tokio_tungstenite::tungstenite::Message;

use crate::identity::Identity;
use crate::input::{self, InputTx};
use crate::media::{ExtensionStatus, Media};
use crate::pairing::Pairing;
use crate::protocol::{ClientMsg, HostMsg, MediaAction, PROTOCOL_VERSION};
use crate::sleep::{Plan, SleepTimer, VolumeState};
use crate::volume::{self, Volume};

pub const SERVICE_TYPE: &str = "_bedside._tcp.local.";
const DEFAULT_PORT: u16 = 47900;

#[derive(Debug, Clone)]
pub enum HostEvent {
    Listening,
    /// A new phone paired with the PIN (it connects right after).
    Paired(String),
    Connected(String),
    Disconnected(String),
    Extension(bool),
    Failed(String),
}

impl fmt::Display for HostEvent {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            HostEvent::Listening => write!(f, "listening for phones"),
            HostEvent::Paired(d) => write!(f, "{d} paired"),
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
    /// The last volume we read or set, shared by every connection.
    volume: VolumeState,
    volume_worker: volume::Worker,
    sleep: Arc<SleepTimer>,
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
        let media = Media::start();
        let volume: VolumeState = Arc::new(tokio::sync::watch::channel(None).0);
        Ok(Self {
            name: display_name(),
            port,
            pairing: Pairing::load(),
            identity: Identity::load_or_create()?,
            sleep: SleepTimer::new(media.clone(), volume.clone()),
            media,
            volume_worker: volume::Worker::start(volume.clone())?,
            volume,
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

    /// Revokes every paired phone and closes the connections that are open,
    /// for a lost phone or someone who should no longer have control.
    pub fn forget_phones(&self) -> usize {
        let n = self.pairing.forget_all();
        for c in self.controls.lock().unwrap().iter() {
            c.kick.notify_one();
        }
        n
    }

    fn release(&self, id: u64) {
        self.controls.lock().unwrap().retain(|c| c.id != id);
    }

    /// "Address" as the phone's "Type it instead" screen wants it: the LAN IP,
    /// with the port only when it isn't the default.
    pub fn address(&self) -> Option<String> {
        let ip = lan_ip()?;
        Some(if self.port == DEFAULT_PORT { ip.to_string() } else { format!("{ip}:{}", self.port) })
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
            let local_ip = stream.local_addr().ok().map(|a| a.ip());
            // Plain TCP probes (the phone resolving our address) never finish a handshake.
            let Ok(stream) = host.identity.acceptor.accept(stream).await else { return };
            if let Err(e) = serve(stream, addr, local_ip, &host, &events).await {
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
                    format!("Port {port} is in use (is Bedside already running?), retrying…")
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
    let os = match std::env::consts::OS {
        "macos" => "mac",
        other => other,
    };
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
            ("os", os),
            ("name", host_name),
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

/// Optional features this agent offers, listed in `welcome`.
fn features() -> Vec<&'static str> {
    let mut f = vec!["sleep", "open", "trackpad"];
    if volume::SUPPORTED {
        f.insert(0, "volume");
    }
    f
}

async fn serve<S>(
    stream: S,
    addr: SocketAddr,
    local_ip: Option<std::net::IpAddr>,
    host: &Host,
    events: &Events,
) -> anyhow::Result<()>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let Ok(ws) = tokio_tungstenite::accept_async(stream).await else { return Ok(()) };
    let (mut tx, mut rx) = ws.split();

    // Handshake: the first frame must be a valid hello.
    let (device, conn, kick) = match next_msg(&mut rx).await? {
        Some(ClientMsg::Hello { name, pin, token, .. }) => {
            match host.pairing.authorize(&name, pin.as_deref(), token.as_deref()) {
                Ok(granted) => {
                    // A phone that came back with its token was paired before.
                    let paired = token.as_deref() != Some(granted.as_str());
                    let Some((conn, kick)) = host.admit(&name) else {
                        let msg = "Too many phones are connected to this computer. Disconnect one, then try again.";
                        tx.send(text(&HostMsg::Error { msg: msg.into(), code: Some("busy") })).await?;
                        return Ok(());
                    };
                    let macs = tokio::task::spawn_blocking(move || crate::macs::for_ip(local_ip)).await.unwrap_or_default();
                    tx.send(text(&HostMsg::Welcome {
                        token: granted,
                        host: host.name.clone(),
                        os: std::env::consts::OS,
                        v: PROTOCOL_VERSION,
                        macs: (!macs.is_empty()).then_some(macs),
                        features: Some(features()),
                    }))
                    .await?;
                    if paired {
                        events(HostEvent::Paired(name.clone()));
                    }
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

fn extension_msg(e: &ExtensionStatus) -> HostMsg {
    HostMsg::Extension { connected: e.connected, browser: e.browser.clone() }
}

fn volume_msg(v: Volume) -> HostMsg {
    HostMsg::Volume { level: v.level, muted: v.muted }
}

async fn control_loop<Tx, Rx>(tx: &mut Tx, rx: &mut Rx, host: &Host) -> anyhow::Result<()>
where
    Tx: SinkExt<Message, Error = tokio_tungstenite::tungstenite::Error> + Unpin,
    Rx: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    let mut state = host.media.subscribe();
    let mut extension = host.media.extension_status();
    let mut sleep = host.sleep.subscribe();
    let mut vol = host.volume.subscribe();
    // Replies from work done off this loop (volume, media commands).
    let (out, mut outbox) = mpsc::unbounded_channel::<HostMsg>();
    let media_jobs = media_runner(host.media.clone(), host.input.clone(), out.clone());
    let sessions = state.borrow_and_update().clone();
    tx.send(text(&HostMsg::State { sessions })).await?;
    let ext = extension_msg(&extension.borrow_and_update());
    tx.send(text(&ext)).await?;
    let sleeping = sleep.borrow_and_update().msg();
    tx.send(text(&sleeping)).await?;
    // Someone may have changed it on the computer since; the watch sends it below.
    vol.borrow_and_update();
    if volume::SUPPORTED {
        host.volume_worker.refresh();
    }
    let mut told_accessibility = false;
    let mut deadline = tokio::time::Instant::now() + SILENCE;
    loop {
        tokio::select! {
            changed = state.changed() => {
                if changed.is_err() { break }
                let sessions = state.borrow_and_update().clone();
                tx.send(text(&HostMsg::State { sessions })).await?;
            }
            Ok(()) = extension.changed() => {
                let msg = extension_msg(&extension.borrow_and_update());
                tx.send(text(&msg)).await?;
            }
            Ok(()) = sleep.changed() => {
                let msg = sleep.borrow_and_update().msg();
                tx.send(text(&msg)).await?;
            }
            Ok(()) = vol.changed() => {
                let v = *vol.borrow_and_update();
                if let Some(v) = v {
                    tx.send(text(&volume_msg(v))).await?;
                }
            }
            Some(msg) = outbox.recv() => tx.send(text(&msg)).await?,
            msg = next_msg(rx) => {
                deadline = tokio::time::Instant::now() + SILENCE;
                let Some(msg) = msg? else { break };
                match msg {
                    ClientMsg::Ping => tx.send(text(&HostMsg::Pong)).await?,
                    ClientMsg::Hello { .. } => {}
                    m @ ClientMsg::Media { .. } => {
                        let _ = media_jobs.send(m);
                    }
                    ClientMsg::Volume { action, level } => {
                        // Every connection, this one included, hears the new level through `vol`.
                        host.volume_worker.change(action, level, out.clone());
                    }
                    ClientMsg::Sleep { minutes, end_of_episode, session, cancel } => {
                        let result = if cancel == Some(true) {
                            host.sleep.cancel();
                            Ok(())
                        } else if end_of_episode == Some(true) {
                            host.sleep.start(Plan::EndOfEpisode(session))
                        } else if let Some(m) = minutes {
                            host.sleep.start(Plan::Minutes(m))
                        } else {
                            Err(anyhow::anyhow!("Pick how long the sleep timer should run."))
                        };
                        if let Err(e) = result {
                            tx.send(text(&HostMsg::Error { msg: e.to_string(), code: Some("sleep") })).await?;
                        }
                    }
                    ClientMsg::Open { site, query } => {
                        let url = crate::open::url(site, query.as_deref());
                        if let Err(e) = tokio::task::spawn_blocking(move || crate::open::in_browser(&url)).await? {
                            tx.send(text(&HostMsg::Error { msg: e.to_string(), code: Some("open") })).await?;
                        }
                    }
                    // Trackpad and keyboard.
                    other => {
                        if !told_accessibility && !crate::permissions::accessibility() {
                            told_accessibility = true;
                            let msg = format!(
                                "To use the trackpad and keyboard, allow Bedside in System Settings › Privacy & Security › Accessibility on {}.",
                                host.name
                            );
                            tx.send(text(&HostMsg::Error { msg, code: Some("accessibility") })).await?;
                        }
                        host.input.send(other)?;
                    }
                }
            }
            _ = tokio::time::sleep_until(deadline) => {
                anyhow::bail!("no word from the device for {} s", SILENCE.as_secs());
            }
        }
    }
    Ok(())
}

/// Runs one connection's media commands in order, off its read loop: on a
/// Mac each one starts a process, on Windows it waits for the SMTC thread,
/// and the loop has to keep reading (pings, the next tap) meanwhile.
fn media_runner(media: Arc<Media>, input: InputTx, out: mpsc::UnboundedSender<HostMsg>) -> mpsc::UnboundedSender<ClientMsg> {
    let (jobs, mut rx) = mpsc::unbounded_channel::<ClientMsg>();
    tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            let ClientMsg::Media { session, action, pos_ms, delta_ms, value } = msg else { continue };
            let result = if action == MediaAction::Fullscreen {
                fullscreen(&media, &session, &input).await
            } else {
                let media = media.clone();
                tokio::task::spawn_blocking(move || media.command(&session, action, pos_ms, delta_ms, value))
                    .await
                    .unwrap_or_else(|e| Err(e.into()))
            };
            if let Err(e) = result {
                let _ = out.send(HostMsg::Error { msg: e.to_string(), code: Some("media") });
            }
        }
    });
    jobs
}

async fn fullscreen(media: &Media, session: &str, input: &InputTx) -> anyhow::Result<()> {
    let target = media.bring_forward(session)?;
    let press = tokio::task::spawn_blocking(move || crate::front::prepare(&target)).await?;
    // Give the browser or app a moment to come to the front.
    tokio::time::sleep(std::time::Duration::from_millis(350)).await;
    input.send(press)?;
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
