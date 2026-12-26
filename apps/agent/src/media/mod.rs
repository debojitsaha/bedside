//! The media hub: merges what the OS reports (Windows SMTC, macOS
//! MediaRemote) with what the browser extension reports, publishes one list
//! of sessions to every phone, and routes each command to whoever owns that
//! session.

use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::{mpsc, watch};

use crate::protocol::MediaAction;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

/// One thing that is (or was just) playing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionState {
    /// `os:<app id>` or `ext:<tab id>`. Stable while the session lives.
    pub id: String,
    pub source: Source,
    /// What the user would call the app: "Spotify", "Netflix", "Google Chrome".
    pub app: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    /// A `data:` or `https:` URL.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub artwork: Option<String>,
    pub pos_ms: i64,
    /// 0 when unknown (live streams, some players).
    pub dur_ms: i64,
    pub playing: bool,
    /// Epoch ms at which `pos_ms` was true.
    pub at: i64,
    /// Which actions work here: play_pause, next, prev, seek, skip_intro,
    /// next_episode, subtitles.
    pub caps: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Source {
    Os,
    Browser,
}

impl SessionState {
    /// Where playback is now, extrapolated from `pos_ms` at `at`.
    pub fn position_now(&self) -> i64 {
        let pos = if self.playing { self.pos_ms + (now_ms() - self.at).max(0) } else { self.pos_ms };
        if self.dur_ms > 0 { pos.clamp(0, self.dur_ms) } else { pos.max(0) }
    }
}

pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// What a platform backend must do. Each runs its own thread and pushes
/// full snapshots through the `publish` callback it was started with.
pub trait OsMedia: Send + Sync {
    /// `pos_ms` is set for `SeekTo` (the hub turns `SeekBy` into `SeekTo`).
    fn command(&self, session: &str, action: MediaAction, pos_ms: Option<i64>) -> anyhow::Result<()>;
}

pub type Publish = Arc<dyn Fn(Vec<SessionState>) + Send + Sync>;

pub struct Media {
    os_sessions: Mutex<Vec<SessionState>>,
    browser_sessions: Mutex<Vec<SessionState>>,
    state: watch::Sender<Vec<SessionState>>,
    os: Mutex<Option<Box<dyn OsMedia>>>,
    /// Lines to the browser extension, while its bridge is connected.
    extension: Mutex<Option<mpsc::UnboundedSender<String>>>,
    /// The browser the extension runs in, as it reports itself.
    browser_app: Mutex<Option<String>>,
}

/// Where a fullscreen key press has to land.
pub enum FrontTarget {
    /// A browser tab, now focused by the extension. Holds the browser's name.
    Browser(Option<String>),
    /// A desktop app, by its OS session id (`os:<bundle or app id>`).
    App(String),
}

impl Media {
    pub fn start() -> Arc<Self> {
        let (state, _) = watch::channel(Vec::new());
        let media = Arc::new(Self {
            os_sessions: Mutex::new(Vec::new()),
            browser_sessions: Mutex::new(Vec::new()),
            state,
            os: Mutex::new(None),
            extension: Mutex::new(None),
            browser_app: Mutex::new(None),
        });
        let weak = Arc::downgrade(&media);
        let publish: Publish = Arc::new(move |sessions| {
            if let Some(media) = weak.upgrade() {
                *media.os_sessions.lock().unwrap() = sessions;
                media.publish();
            }
        });
        match start_os(publish) {
            Ok(Some(os)) => *media.os.lock().unwrap() = Some(os),
            Ok(None) => eprintln!("system media: not supported on this OS yet; browser sessions still work"),
            Err(e) => eprintln!("system media unavailable: {e:#}"),
        }
        media
    }

    pub fn subscribe(&self) -> watch::Receiver<Vec<SessionState>> {
        self.state.subscribe()
    }

    pub fn snapshot(&self) -> Vec<SessionState> {
        self.state.borrow().clone()
    }

    /// The extension's bridge connected (or reconnected).
    pub fn attach_extension(&self, tx: mpsc::UnboundedSender<String>) {
        *self.extension.lock().unwrap() = Some(tx);
    }

    pub fn detach_extension(&self) {
        *self.extension.lock().unwrap() = None;
        self.set_browser(Vec::new());
    }

    pub fn set_browser_app(&self, app: Option<String>) {
        if app.is_some() {
            *self.browser_app.lock().unwrap() = app;
        }
    }

    /// Get a session's player to the front of its window, ready for a key press.
    pub fn bring_forward(&self, session: &str) -> anyhow::Result<FrontTarget> {
        let current = self.snapshot().into_iter().find(|s| s.id == session);
        let Some(current) = current else { anyhow::bail!("no session {session}") };
        match current.source {
            Source::Os => Ok(FrontTarget::App(current.id)),
            Source::Browser => {
                let ext = self.extension.lock().unwrap();
                let Some(tx) = ext.as_ref() else { anyhow::bail!("the browser extension isn't connected") };
                let line = serde_json::json!({ "t": "focus", "session": session.trim_start_matches("ext:") });
                tx.send(line.to_string()).map_err(|_| anyhow::anyhow!("the browser extension went away"))?;
                Ok(FrontTarget::Browser(self.browser_app.lock().unwrap().clone()))
            }
        }
    }

    pub fn set_browser(&self, mut sessions: Vec<SessionState>) {
        for s in &mut sessions {
            s.source = Source::Browser;
            if !s.id.starts_with("ext:") {
                s.id = format!("ext:{}", s.id);
            }
        }
        *self.browser_sessions.lock().unwrap() = sessions;
        self.publish();
    }

    fn publish(&self) {
        let os = self.os_sessions.lock().unwrap().clone();
        let browser = self.browser_sessions.lock().unwrap().clone();
        let merged = merge(os, browser);
        self.state.send_if_modified(|current| {
            if *current == merged {
                false
            } else {
                *current = merged;
                true
            }
        });
    }

    pub fn command(
        &self,
        session: &str,
        action: MediaAction,
        pos_ms: Option<i64>,
        delta_ms: Option<i64>,
    ) -> anyhow::Result<()> {
        let current = self.snapshot().into_iter().find(|s| s.id == session);
        let Some(current) = current else { anyhow::bail!("no session {session}") };
        if !current.caps.iter().any(|c| c == action.cap()) {
            anyhow::bail!("{session} can't {:?}", action);
        }
        // Everyone gets an absolute target: phones and OS APIs disagree on
        // where "now" is by a few hundred ms, the agent's guess is the fairest.
        let (action, pos_ms) = match action {
            MediaAction::SeekBy => {
                let target = current.position_now() + delta_ms.unwrap_or(0);
                let target = if current.dur_ms > 0 { target.clamp(0, current.dur_ms) } else { target.max(0) };
                (MediaAction::SeekTo, Some(target))
            }
            MediaAction::SeekTo => (action, pos_ms.map(|p| p.max(0))),
            other => (other, None),
        };
        match current.source {
            Source::Os => {
                let os = self.os.lock().unwrap();
                let Some(os) = os.as_ref() else { anyhow::bail!("system media isn't available") };
                os.command(session, action, pos_ms)
            }
            Source::Browser => {
                let ext = self.extension.lock().unwrap();
                let Some(tx) = ext.as_ref() else { anyhow::bail!("the browser extension isn't connected") };
                let line = serde_json::json!({
                    "t": "media",
                    "session": session.trim_start_matches("ext:"),
                    "action": action,
                    "pos_ms": pos_ms,
                });
                tx.send(line.to_string()).map_err(|_| anyhow::anyhow!("the browser extension went away"))
            }
        }
    }
}

/// Browser tabs also show up as OS sessions (Chrome and Edge publish their
/// Media Session to the OS). When the extension knows a tab, its richer
/// session wins and the OS copy is dropped. Playing sessions sort first.
fn merge(os: Vec<SessionState>, browser: Vec<SessionState>) -> Vec<SessionState> {
    let norm = |s: &str| s.trim().to_lowercase();
    let tab_titles: Vec<String> = browser.iter().map(|b| norm(&b.title)).filter(|t| !t.is_empty()).collect();
    let site_names: Vec<String> = browser.iter().map(|b| norm(&b.app)).collect();
    // Same video, told apart from the title alone: Netflix gives the OS just
    // "Netflix" while the extension reads the real title off the page.
    let same_video = |o: &SessionState| {
        browser.iter().any(|b| {
            o.dur_ms > 60_000
                && (o.dur_ms - b.dur_ms).abs() <= 3_000
                && (o.position_now() - b.position_now()).abs() <= 10_000
        })
    };
    let mut out: Vec<SessionState> = os
        .into_iter()
        .filter(|o| {
            let t = norm(&o.title);
            let named = !t.is_empty()
                && (site_names.contains(&t) || tab_titles.iter().any(|bt| bt.contains(&t) || t.contains(bt.as_str())));
            !named && !same_video(o)
        })
        .collect();
    out.extend(browser);
    out.sort_by_key(|s| (!s.playing, s.source == Source::Os));
    out
}

#[cfg(windows)]
fn start_os(publish: Publish) -> anyhow::Result<Option<Box<dyn OsMedia>>> {
    Ok(Some(Box::new(windows::Smtc::start(publish)?)))
}

#[cfg(target_os = "macos")]
fn start_os(publish: Publish) -> anyhow::Result<Option<Box<dyn OsMedia>>> {
    Ok(Some(Box::new(macos::NowPlaying::start(publish)?)))
}

#[cfg(not(any(windows, target_os = "macos")))]
fn start_os(_publish: Publish) -> anyhow::Result<Option<Box<dyn OsMedia>>> {
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(id: &str, source: Source, title: &str, playing: bool) -> SessionState {
        SessionState {
            id: id.into(),
            source,
            app: "x".into(),
            title: title.into(),
            subtitle: None,
            artwork: None,
            pos_ms: 0,
            dur_ms: 1000,
            playing,
            at: 0,
            caps: vec!["play_pause".into()],
        }
    }

    #[test]
    fn extension_tab_replaces_its_os_copy() {
        let os = vec![s("os:chrome", Source::Os, "Dark", true), s("os:spotify", Source::Os, "Song", false)];
        let browser = vec![s("ext:7", Source::Browser, "Dark | Netflix", true)];
        let merged = merge(os, browser);
        let ids: Vec<_> = merged.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(ids, ["ext:7", "os:spotify"]);
    }

    #[test]
    fn netflix_os_copy_with_generic_title_is_dropped() {
        let mut os = s("os:com.google.Chrome", Source::Os, "Netflix", true);
        os.dur_ms = 10_000_000;
        os.pos_ms = 900_000;
        let mut tab = s("ext:3", Source::Browser, "O.M Operation Mole", true);
        tab.app = "Netflix".into();
        tab.dur_ms = 10_000_500;
        tab.pos_ms = 901_000;
        let merged = merge(vec![os], vec![tab]);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0].id, "ext:3");
    }

    #[test]
    fn position_is_clamped() {
        let mut x = s("os:a", Source::Os, "t", false);
        x.pos_ms = 5000;
        assert_eq!(x.position_now(), 1000);
    }
}
