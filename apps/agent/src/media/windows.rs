//! Windows: the Global System Media Transport Controls (SMTC) session
//! manager, Windows 10 1809+. Every app that shows up in the volume flyout's
//! media controls (Chrome, Edge, Spotify, VLC, the Netflix app...) is here.
//!
//! All WinRT calls stay on one thread, which polls and also runs commands.

use std::collections::HashMap;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use base64::Engine;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize};

use super::{OsMedia, Publish, SessionState, Source};
use crate::protocol::MediaAction;

const POLL: Duration = Duration::from_millis(300);
/// After a command, look again this soon: the app needs a moment to update
/// what it reports, and the phone wants to see the result.
const SETTLE: Duration = Duration::from_millis(120);
/// 100 ns ticks between 1601-01-01 (WinRT DateTime) and 1970-01-01.
const EPOCH_DIFF_TICKS: i64 = 116_444_736_000_000_000;

type Reply = mpsc::Sender<anyhow::Result<()>>;
struct Cmd(String, MediaAction, Option<i64>, Reply);

pub struct Smtc {
    tx: std::sync::Mutex<mpsc::Sender<Cmd>>,
}

impl Smtc {
    pub fn start(publish: Publish) -> anyhow::Result<Self> {
        let (tx, rx) = mpsc::channel::<Cmd>();
        let (ready_tx, ready_rx) = mpsc::channel();
        thread::Builder::new().name("smtc".into()).spawn(move || {
            unsafe {
                let _ = RoInitialize(RO_INIT_MULTITHREADED);
            }
            let manager = match Manager::RequestAsync().and_then(|op| op.join()) {
                Ok(m) => {
                    let _ = ready_tx.send(Ok(()));
                    m
                }
                Err(e) => {
                    let _ = ready_tx.send(Err(anyhow::anyhow!("SMTC unavailable: {e}")));
                    return;
                }
            };
            let mut poller = Poller::default();
            let mut next_poll = Instant::now();
            loop {
                match rx.recv_timeout(next_poll.saturating_duration_since(Instant::now())) {
                    Ok(Cmd(id, action, pos, reply)) => {
                        let _ = reply.send(poller.command(&manager, &id, action, pos));
                        next_poll = next_poll.min(Instant::now() + SETTLE);
                        continue;
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                }
                match poller.poll(&manager) {
                    Ok(sessions) => publish(sessions),
                    Err(e) => eprintln!("smtc poll: {e}"),
                }
                next_poll = Instant::now() + POLL;
            }
        })?;
        ready_rx.recv()??;
        Ok(Self { tx: std::sync::Mutex::new(tx) })
    }
}

impl OsMedia for Smtc {
    fn command(&self, session: &str, action: MediaAction, pos_ms: Option<i64>) -> anyhow::Result<()> {
        let (reply, wait) = mpsc::channel();
        self.tx.lock().unwrap().send(Cmd(session.to_string(), action, pos_ms, reply))?;
        wait.recv_timeout(Duration::from_secs(5))?
    }
}

#[derive(Default)]
struct Poller {
    /// (app, title) -> data URL, so artwork is read once per track.
    artwork: HashMap<(String, String), Option<String>>,
}

impl Poller {
    fn sessions(manager: &Manager) -> windows::core::Result<Vec<(String, Session)>> {
        let mut seen: HashMap<String, usize> = HashMap::new();
        let mut out = Vec::new();
        for session in manager.GetSessions()? {
            let app = session.SourceAppUserModelId()?.to_string();
            // Two tabs of the same browser share an app id: number the rest.
            let n = seen.entry(app.clone()).or_default();
            let id = if *n == 0 { format!("os:{app}") } else { format!("os:{app}#{n}") };
            *n += 1;
            out.push((id, session));
        }
        Ok(out)
    }

    fn poll(&mut self, manager: &Manager) -> windows::core::Result<Vec<SessionState>> {
        let mut out = Vec::new();
        for (id, session) in Self::sessions(manager)? {
            let app_id = session.SourceAppUserModelId()?.to_string();
            let props = session.TryGetMediaPropertiesAsync()?.join()?;
            let title = props.Title()?.to_string();
            if title.is_empty() {
                continue;
            }
            let artist = props.Artist()?.to_string();
            let info = session.GetPlaybackInfo()?;
            let playing = info.PlaybackStatus()? == Status::Playing;
            let controls = info.Controls()?;
            let timeline = session.GetTimelineProperties()?;
            let pos_ms = timeline.Position()?.Duration / 10_000;
            let dur_ms = (timeline.EndTime()?.Duration - timeline.StartTime()?.Duration).max(0) / 10_000;
            let updated = timeline.LastUpdatedTime()?.UniversalTime;
            let at = if updated > EPOCH_DIFF_TICKS { (updated - EPOCH_DIFF_TICKS) / 10_000 } else { super::now_ms() };

            let mut caps = Vec::new();
            if controls.IsPlayPauseToggleEnabled()? || controls.IsPlayEnabled()? || controls.IsPauseEnabled()? {
                caps.push("play_pause".to_string());
            }
            if controls.IsNextEnabled()? {
                caps.push("next".to_string());
            }
            if controls.IsPreviousEnabled()? {
                caps.push("prev".to_string());
            }
            if controls.IsPlaybackPositionEnabled()? && dur_ms > 0 {
                caps.push("seek".to_string());
            }

            let key = (app_id.clone(), title.clone());
            if !self.artwork.contains_key(&key) {
                let art = read_thumbnail(&props).unwrap_or(None);
                self.artwork.insert(key.clone(), art);
            }
            out.push(SessionState {
                id,
                source: Source::Os,
                app: friendly_app(&app_id),
                title,
                subtitle: (!artist.is_empty()).then_some(artist),
                artwork: self.artwork.get(&key).cloned().flatten(),
                pos_ms,
                dur_ms,
                playing,
                at,
                caps,
                site: None,
                speed: None,
                audio_tracks: None,
                up_next: None,
                subtitles: None,
                fullscreen: None,
            });
        }
        if self.artwork.len() > 64 {
            self.artwork.clear();
        }
        Ok(out)
    }

    fn command(&mut self, manager: &Manager, id: &str, action: MediaAction, pos: Option<i64>) -> anyhow::Result<()> {
        let sessions = Self::sessions(manager)?;
        let Some((_, session)) = sessions.into_iter().find(|(sid, _)| sid == id) else {
            anyhow::bail!("{id} stopped playing");
        };
        let ok = match action {
            MediaAction::Play => session.TryPlayAsync()?.join()?,
            MediaAction::Pause => session.TryPauseAsync()?.join()?,
            MediaAction::PlayPause => session.TryTogglePlayPauseAsync()?.join()?,
            MediaAction::Next => session.TrySkipNextAsync()?.join()?,
            MediaAction::Prev => session.TrySkipPreviousAsync()?.join()?,
            MediaAction::SeekTo => {
                let ticks = pos.unwrap_or(0) * 10_000;
                session.TryChangePlaybackPositionAsync(ticks)?.join()?
            }
            other => anyhow::bail!("{other:?} needs the browser extension"),
        };
        if !ok {
            anyhow::bail!("the app refused {action:?}");
        }
        Ok(())
    }
}

fn read_thumbnail(
    props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> windows::core::Result<Option<String>> {
    let Ok(thumb) = props.Thumbnail() else { return Ok(None) };
    let stream = thumb.OpenReadAsync()?.join()?;
    let size = stream.Size()?;
    // Base64 grows it by a third; keep the data URL under the cap.
    if size == 0 || size as usize > super::MAX_ARTWORK_URL / 4 * 3 - 64 {
        return Ok(None);
    }
    let size = size as u32;
    let mime = stream.ContentType().map(|m| m.to_string()).unwrap_or_default();
    let reader = DataReader::CreateDataReader(&stream)?;
    reader.LoadAsync(size)?.join()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf)?;
    let mime = if mime.is_empty() { "image/png".to_string() } else { mime };
    Ok(Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(buf))))
}

/// "Spotify.exe", "Chrome", "Microsoft.ZuneVideo_8wekyb3d8bbwe!Microsoft.ZuneVideo" -> a name people know.
fn friendly_app(app_id: &str) -> String {
    let lower = app_id.to_lowercase();
    let known = [
        ("chrome", "Google Chrome"),
        ("msedge", "Microsoft Edge"),
        ("firefox", "Firefox"),
        ("brave", "Brave"),
        ("spotify", "Spotify"),
        ("vlc", "VLC"),
        ("netflix", "Netflix"),
        ("primevideo", "Prime Video"),
        ("zunevideo", "Movies & TV"),
        ("zunemusic", "Media Player"),
    ];
    if let Some((_, name)) = known.iter().find(|(k, _)| lower.contains(k)) {
        return name.to_string();
    }
    let base = app_id.rsplit(['\\', '!']).next().unwrap_or(app_id);
    base.trim_end_matches(".exe").to_string()
}
