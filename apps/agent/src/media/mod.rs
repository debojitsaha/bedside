//! The media hub: merges what the OS reports (Windows SMTC, macOS
//! MediaRemote) with what the browser extension reports, publishes one list
//! of sessions to every phone, and routes each command to whoever owns that
//! session.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::{mpsc, watch};

use crate::protocol::{MediaAction, MediaValue};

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
    /// next_episode, subtitles, fullscreen, speed, audio, up_next.
    pub caps: Vec<String>,
    /// Site id from the extension: netflix, youtube, prime, hotstar, ...
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub site: Option<String>,
    /// Playback rate, 1 = normal (cap `speed`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
    /// Audio languages (cap `audio`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio_tracks: Option<Vec<Track>>,
    /// What plays next on this site (cap `up_next`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub up_next: Option<Vec<UpNextItem>>,
    /// Whether subtitles are showing (cap `subtitles`), when the site says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitles: Option<bool>,
    /// Whether the player is fullscreen (browser sessions), when the tab says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fullscreen: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Track {
    pub id: String,
    pub label: String,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UpNextItem {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub artwork: Option<String>,
}

/// Whether the browser extension's bridge is connected, and its browser.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ExtensionStatus {
    pub connected: bool,
    pub browser: Option<String>,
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

/// Phones get artwork inside every `state` frame, so big images are left out.
#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))]
pub const MAX_ARTWORK_URL: usize = 200 * 1024;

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

/// How long a play or pause from a phone shows before the player confirms
/// it. Players report late (Windows is polled, MediaRemote debounces), and
/// one that never agrees is believed after this.
const EXPECT_MS: i64 = 1500;

pub struct Media {
    /// For timers that outlive a call.
    me: std::sync::Weak<Media>,
    os_sessions: Mutex<Vec<SessionState>>,
    browser_sessions: Mutex<Vec<SessionState>>,
    state: watch::Sender<Vec<SessionState>>,
    os: Mutex<Option<Box<dyn OsMedia>>>,
    /// Lines to the browser extension, while its bridge is connected.
    extension: Mutex<Option<mpsc::UnboundedSender<String>>>,
    /// The browser the extension runs in, as it reports itself.
    browser_app: Mutex<Option<String>>,
    extension_status: watch::Sender<ExtensionStatus>,
    /// Session id -> (playing, until epoch ms): see `EXPECT_MS`.
    expected: Mutex<HashMap<String, (bool, i64)>>,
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
        let media = Arc::new_cyclic(|me| Self {
            me: me.clone(),
            os_sessions: Mutex::new(Vec::new()),
            browser_sessions: Mutex::new(Vec::new()),
            state,
            os: Mutex::new(None),
            extension: Mutex::new(None),
            browser_app: Mutex::new(None),
            extension_status: watch::channel(ExtensionStatus::default()).0,
            expected: Mutex::new(HashMap::new()),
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

    /// Follows the extension connecting, disconnecting and naming its browser.
    pub fn extension_status(&self) -> watch::Receiver<ExtensionStatus> {
        self.extension_status.subscribe()
    }

    /// The extension's bridge connected (or reconnected).
    pub fn attach_extension(&self, tx: mpsc::UnboundedSender<String>) {
        *self.extension.lock().unwrap() = Some(tx);
        self.update_extension_status(true);
    }

    pub fn detach_extension(&self) {
        *self.extension.lock().unwrap() = None;
        self.set_browser(Vec::new());
        self.update_extension_status(false);
    }

    pub fn set_browser_app(&self, app: Option<String>) {
        if app.is_some() {
            *self.browser_app.lock().unwrap() = app;
            let connected = self.extension.lock().unwrap().is_some();
            self.update_extension_status(connected);
        }
    }

    fn update_extension_status(&self, connected: bool) {
        let status = ExtensionStatus { connected, browser: self.browser_app.lock().unwrap().clone() };
        self.extension_status.send_if_modified(|current| {
            let changed = *current != status;
            *current = status;
            changed
        });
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
        let mut merged = merge(os, browser);
        apply_expected(&mut self.expected.lock().unwrap(), &mut merged, now_ms());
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
        value: Option<MediaValue>,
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
        let expect = match action {
            MediaAction::PlayPause => Some(!current.playing),
            MediaAction::Play => Some(true),
            MediaAction::Pause => Some(false),
            _ => None,
        };
        if let Some(playing) = expect {
            self.expected.lock().unwrap().insert(session.to_string(), (playing, now_ms() + EXPECT_MS));
            self.publish();
        }
        let result = self.route(&current, action, pos_ms, value);
        if expect.is_some() {
            if result.is_err() {
                self.expected.lock().unwrap().remove(session);
                self.publish();
            } else if let Ok(rt) = tokio::runtime::Handle::try_current() {
                // Believe the player again if it never agreed.
                let me = self.me.clone();
                rt.spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(EXPECT_MS as u64 + 50)).await;
                    if let Some(media) = me.upgrade() {
                        media.publish();
                    }
                });
            }
        }
        result
    }

    fn route(
        &self,
        current: &SessionState,
        action: MediaAction,
        pos_ms: Option<i64>,
        value: Option<MediaValue>,
    ) -> anyhow::Result<()> {
        let session = current.id.as_str();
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
                    "value": value,
                });
                tx.send(line.to_string()).map_err(|_| anyhow::anyhow!("the browser extension went away"))
            }
        }
    }
}

/// Shows the play or pause a phone just asked for until the session's own
/// report agrees or the wait runs out; then the report stands.
fn apply_expected(expected: &mut HashMap<String, (bool, i64)>, sessions: &mut [SessionState], now: i64) {
    expected.retain(|id, &mut (playing, until)| {
        let Some(s) = sessions.iter_mut().find(|s| &s.id == id) else { return false };
        if until <= now || s.playing == playing {
            return false;
        }
        s.pos_ms = s.position_now();
        s.at = now;
        s.playing = playing;
        true
    });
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
            site: None,
            speed: None,
            audio_tracks: None,
            up_next: None,
            subtitles: None,
            fullscreen: None,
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
    fn extension_session_keeps_phase_3_fields() {
        let json = r#"{"id":"7","source":"browser","app":"YouTube","title":"t","pos_ms":0,"dur_ms":0,
            "playing":true,"at":0,"caps":["speed","audio","up_next","subtitles"],"site":"youtube","speed":1.5,"subtitles":true,"fullscreen":false,
            "audio_tracks":[{"id":"en","label":"English","active":true}],
            "up_next":[{"id":"abc","title":"Next","artwork":"https://i.ytimg.com/vi/abc/hqdefault.jpg"}]}"#;
        let s: SessionState = serde_json::from_str(json).unwrap();
        assert_eq!(s.site.as_deref(), Some("youtube"));
        assert_eq!(s.speed, Some(1.5));
        assert_eq!(s.subtitles, Some(true));
        assert_eq!(s.fullscreen, Some(false));
        assert_eq!(s.audio_tracks.as_ref().unwrap()[0].label, "English");
        assert_eq!(s.up_next.as_ref().unwrap()[0].subtitle, None);
        let out = serde_json::to_string(&s).unwrap();
        assert!(out.contains(r#""site":"youtube""#) && !out.contains(r#""subtitle":"#));
        assert!(out.contains(r#""fullscreen":false"#));
        // An older extension says nothing about fullscreen: the field stays out.
        let old: SessionState = serde_json::from_str(&json.replace(r#""fullscreen":false,"#, "")).unwrap();
        assert_eq!(old.fullscreen, None);
        assert!(!serde_json::to_string(&old).unwrap().contains("fullscreen"));
    }

    #[test]
    fn a_phone_play_pause_shows_until_the_player_agrees() {
        let mut expected = HashMap::from([("os:a".to_string(), (false, 1_500))]);
        // The player still says playing: the phone's pause shows anyway.
        let mut sessions = vec![s("os:a", Source::Os, "t", true)];
        apply_expected(&mut expected, &mut sessions, 1_000);
        assert!(!sessions[0].playing && sessions[0].at == 1_000);
        // It agrees: the report stands and the wait ends.
        let mut sessions = vec![s("os:a", Source::Os, "t", false)];
        apply_expected(&mut expected, &mut sessions, 1_200);
        assert!(expected.is_empty());
        // A player that never agrees is believed once the wait runs out.
        let mut expected = HashMap::from([("os:a".to_string(), (false, 1_500))]);
        let mut sessions = vec![s("os:a", Source::Os, "t", true)];
        apply_expected(&mut expected, &mut sessions, 1_600);
        assert!(sessions[0].playing && expected.is_empty());
    }

    #[test]
    fn position_is_clamped() {
        let mut x = s("os:a", Source::Os, "t", false);
        x.pos_ms = 5000;
        assert_eq!(x.position_now(), 1000);
    }
}
