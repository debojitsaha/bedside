//! The local bridge the browser extension reaches through Chrome's Native
//! Messaging. Chrome starts `bedside-agent --native-host`, which connects
//! here over loopback and proves it runs as this user by sending a secret
//! that only this user can read. Web pages can't reach Native Messaging,
//! and they can't read the secret, so no site can drive the agent.
//!
//! Framing on this socket: one JSON object per line.
//!   extension -> agent: {"t":"sessions","sessions":[SessionState...]}
//!   agent -> extension: {"t":"media","session":"<tab id>","action":"seek_to","pos_ms":123}

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Deserialize;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::sync::mpsc;

use crate::media::{Media, SessionState};
use crate::server::{Events, HostEvent};

pub const DEFAULT_PORT: u16 = 47901;

#[derive(Deserialize)]
#[serde(tag = "t", rename_all = "snake_case")]
enum FromExtension {
    Hello { secret: String },
    Sessions {
        sessions: Vec<SessionState>,
        /// The browser the extension runs in, e.g. "Google Chrome".
        #[serde(default)]
        browser: Option<String>,
    },
}

pub fn port() -> u16 {
    std::env::var("BEDSIDE_BRIDGE_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(DEFAULT_PORT)
}

fn secret_path() -> PathBuf {
    crate::identity::config_dir().join("extension-secret")
}

/// The shared secret, made on first use and readable only by this user.
pub fn secret() -> anyhow::Result<String> {
    let path = secret_path();
    if let Ok(s) = std::fs::read_to_string(&path) {
        let s = s.trim().to_string();
        if s.len() >= 32 {
            return Ok(s);
        }
    }
    use rand::RngExt;
    let mut bytes = [0u8; 32];
    rand::rng().fill(&mut bytes);
    let s: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    std::fs::create_dir_all(crate::identity::config_dir())?;
    std::fs::write(&path, &s)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    }
    Ok(s)
}

/// Compare without leaking how many leading bytes matched.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub async fn run(media: Arc<Media>, events: Events) {
    let secret = match secret() {
        Ok(s) => s,
        Err(e) => {
            events(HostEvent::Failed(format!("browser bridge: {e}")));
            return;
        }
    };
    let listener = match TcpListener::bind(("127.0.0.1", port())).await {
        Ok(l) => l,
        Err(e) => {
            events(HostEvent::Failed(format!("browser bridge can't listen on port {}: {e}", port())));
            return;
        }
    };
    // Only the newest bridge connection owns the browser sessions.
    let generation = Arc::new(AtomicU64::new(0));
    loop {
        let Ok((stream, _)) = listener.accept().await else { continue };
        // Lines are small; don't let Nagle hold one back waiting for an ACK.
        let _ = stream.set_nodelay(true);
        let (media, events, secret, generation) = (media.clone(), events.clone(), secret.clone(), generation.clone());
        tokio::spawn(async move {
            let (read, mut write) = stream.into_split();
            let mut lines = BufReader::new(read).lines();
            match lines.next_line().await {
                Ok(Some(line)) => match serde_json::from_str::<FromExtension>(&line) {
                    Ok(FromExtension::Hello { secret: s }) if same(&s, &secret) => {}
                    _ => return,
                },
                _ => return,
            }
            let me = generation.fetch_add(1, Ordering::SeqCst) + 1;
            let (tx, mut rx) = mpsc::unbounded_channel::<String>();
            media.attach_extension(tx);
            events(HostEvent::Extension(true));
            let writer = tokio::spawn(async move {
                while let Some(line) = rx.recv().await {
                    if write.write_all(format!("{line}\n").as_bytes()).await.is_err() {
                        break;
                    }
                }
            });
            while let Ok(Some(line)) = lines.next_line().await {
                match serde_json::from_str::<FromExtension>(&line) {
                    Ok(FromExtension::Sessions { sessions, browser }) => {
                        media.set_browser_app(browser);
                        media.set_browser(sessions)
                    }
                    Ok(FromExtension::Hello { .. }) => {}
                    Err(e) => eprintln!("bad message from extension: {e}"),
                }
            }
            writer.abort();
            if generation.load(Ordering::SeqCst) == me {
                media.detach_extension();
                events(HostEvent::Extension(false));
            }
        });
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn compares_secrets() {
        assert!(super::same("abc", "abc"));
        assert!(!super::same("abc", "abd"));
        assert!(!super::same("abc", "ab"));
    }
}
