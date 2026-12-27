//! The sleep timer. It runs here rather than on the phone so it keeps going
//! when the phone locks. Over the last minute it lowers the volume in ten
//! steps, then pauses whatever plays, sleeps the display and puts the volume
//! back where it was.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::sync::watch;
use tokio::task::{JoinHandle, spawn_blocking};

use crate::media::{Media, SessionState, now_ms};
use crate::protocol::{HostMsg, MediaAction};
use crate::volume::{self, Volume};

const FADE_MS: i64 = 60_000;
const FADE_STEPS: u32 = 10;
/// An episode counts as over this close to its end (credits often get cut).
const EPISODE_END_SLACK_MS: i64 = 3_000;
/// Phones are told again about an episode's end only when it moves this much.
const RESEND_SHIFT_MS: i64 = 5_000;
const TICK: Duration = Duration::from_secs(1);

pub type VolumeState = Arc<watch::Sender<Option<Volume>>>;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SleepState {
    /// Epoch ms; None when no timer runs.
    pub ends_at: Option<i64>,
    pub end_of_episode: bool,
}

impl SleepState {
    pub fn msg(&self) -> HostMsg {
        HostMsg::Sleep { ends_at: self.ends_at, end_of_episode: self.end_of_episode.then_some(true) }
    }
}

pub enum Plan {
    Minutes(f64),
    /// Of this session, or of whatever plays now.
    EndOfEpisode(Option<String>),
}

/// The episode a timer waits for, as it was when the timer started.
#[derive(Debug, Clone, PartialEq)]
struct Episode {
    id: String,
    title: String,
}

#[derive(Debug, PartialEq)]
enum Left {
    Ended,
    Ms(i64),
}

pub struct SleepTimer {
    media: Arc<Media>,
    volume: VolumeState,
    state: watch::Sender<SleepState>,
    run: Mutex<Option<Run>>,
}

struct Run {
    id: u64,
    task: JoinHandle<()>,
    /// The volume before the fade started, to put back.
    faded_from: Arc<Mutex<Option<Volume>>>,
}

impl SleepTimer {
    pub fn new(media: Arc<Media>, volume: VolumeState) -> Arc<Self> {
        Arc::new(Self { media, volume, state: watch::channel(SleepState::default()).0, run: Mutex::new(None) })
    }

    pub fn subscribe(&self) -> watch::Receiver<SleepState> {
        self.state.subscribe()
    }

    /// Starts a timer, replacing any running one. Call from the runtime.
    pub fn start(self: &Arc<Self>, plan: Plan) -> anyhow::Result<()> {
        let now = now_ms();
        let (episode, ends_at) = match plan {
            Plan::Minutes(m) => {
                if !(m > 0.0 && m <= 24.0 * 60.0) {
                    anyhow::bail!("Pick a sleep timer between 1 minute and 24 hours.");
                }
                (None, now + (m * 60_000.0) as i64)
            }
            Plan::EndOfEpisode(session) => {
                let sessions = self.media.snapshot();
                let current = match &session {
                    Some(id) => sessions.iter().find(|s| &s.id == id),
                    None => sessions.iter().find(|s| s.playing),
                };
                let Some(current) = current else { anyhow::bail!("Nothing is playing, so there's no episode to wait for.") };
                if current.dur_ms <= 0 {
                    anyhow::bail!("This video doesn't say how long it is, so the timer can't tell when it ends.");
                }
                let episode = Episode { id: current.id.clone(), title: current.title.clone() };
                let Left::Ms(left) = left(&episode, &sessions) else { anyhow::bail!("This episode is already ending.") };
                (Some(episode), now + left)
            }
        };
        self.cancel();

        static NEXT_RUN: AtomicU64 = AtomicU64::new(1);
        let id = NEXT_RUN.fetch_add(1, Ordering::Relaxed);
        let faded_from = Arc::new(Mutex::new(None));
        let end_of_episode = episode.is_some();
        self.state.send_replace(SleepState { ends_at: Some(ends_at), end_of_episode });
        let task = tokio::spawn(self.clone().count_down(id, episode, ends_at, faded_from.clone()));
        *self.run.lock().unwrap() = Some(Run { id, task, faded_from });
        Ok(())
    }

    /// Stops the timer and undoes any fade right away. Phones hear about it
    /// even when no timer ran, so a cancel always gets an answer.
    pub fn cancel(&self) {
        let run = self.run.lock().unwrap().take();
        if let Some(run) = run {
            run.task.abort();
            let faded_from = run.faded_from.lock().unwrap().take();
            if let Some(v) = faded_from {
                self.restore(v);
            }
        }
        self.state.send_replace(SleepState::default());
    }

    fn restore(&self, v: Volume) {
        let volume = self.volume.clone();
        spawn_blocking(move || match volume::write(v) {
            Ok(()) => {
                volume.send_replace(Some(v));
            }
            Err(e) => eprintln!("couldn't restore the volume: {e:#}"),
        });
    }

    async fn count_down(
        self: Arc<Self>,
        id: u64,
        episode: Option<Episode>,
        mut ends_at: i64,
        faded_from: Arc<Mutex<Option<Volume>>>,
    ) {
        let mut step = 0;
        loop {
            let now = now_ms();
            let mut playing = true;
            if let Some(ep) = &episode {
                let sessions = self.media.snapshot();
                match left(ep, &sessions) {
                    Left::Ended => break,
                    Left::Ms(ms) => {
                        playing = sessions.iter().any(|s| s.id == ep.id && s.playing);
                        if (now + ms - ends_at).abs() >= RESEND_SHIFT_MS {
                            ends_at = now + ms;
                            self.state.send_replace(SleepState { ends_at: Some(ends_at), end_of_episode: true });
                        }
                    }
                }
            }
            let remaining = ends_at - now;
            if remaining <= 0 {
                break;
            }
            // A paused episode isn't getting closer to its end: hold the fade.
            if let Some(next) = fade_step(remaining).filter(|&s| s > step && playing) {
                step = next;
                self.fade_to(step, &faded_from).await;
            }
            tokio::time::sleep(TICK).await;
        }
        self.finish(id, &faded_from).await;
    }

    async fn fade_to(&self, step: u32, faded_from: &Arc<Mutex<Option<Volume>>>) {
        if !volume::SUPPORTED {
            return;
        }
        let original = *faded_from.lock().unwrap();
        let original = match original {
            Some(v) => v,
            None => match spawn_blocking(volume::read).await {
                Ok(Ok(v)) => {
                    *faded_from.lock().unwrap() = Some(v);
                    v
                }
                _ => return,
            },
        };
        let v = Volume { level: faded_level(original.level, step), muted: original.muted };
        if let Ok(Ok(())) = spawn_blocking(move || volume::write(v)).await {
            self.volume.send_replace(Some(v));
        }
    }

    async fn finish(&self, id: u64, faded_from: &Arc<Mutex<Option<Volume>>>) {
        let media = self.media.clone();
        let _ = spawn_blocking(move || {
            for s in media.snapshot().iter().filter(|s| s.playing && s.caps.iter().any(|c| c == "play_pause")) {
                if let Err(e) = media.command(&s.id, MediaAction::Pause, None, None, None) {
                    eprintln!("sleep timer couldn't pause {}: {e:#}", s.id);
                }
            }
            sleep_display();
        })
        .await;
        // Let the pause land before the volume comes back.
        tokio::time::sleep(Duration::from_secs(1)).await;
        let mut run = self.run.lock().unwrap();
        if run.as_ref().is_some_and(|r| r.id == id) {
            *run = None;
            drop(run);
            if let Some(v) = faded_from.lock().unwrap().take() {
                self.restore(v);
            }
            self.state.send_replace(SleepState::default());
        }
    }
}

/// Which of the ten fade steps applies with `remaining_ms` to go, if any.
fn fade_step(remaining_ms: i64) -> Option<u32> {
    if remaining_ms > FADE_MS {
        return None;
    }
    let elapsed = (FADE_MS - remaining_ms.max(0)) as u32;
    Some((elapsed / (FADE_MS as u32 / FADE_STEPS) + 1).min(FADE_STEPS))
}

/// The volume at fade `step` of 10: 90 % of the original at step 1, silent at 10.
fn faded_level(original: u8, step: u32) -> u8 {
    (original as u32 * FADE_STEPS.saturating_sub(step) / FADE_STEPS) as u8
}

/// How long until `episode` ends, judged from the latest sessions. A new
/// title or a vanished session means it's over.
fn left(episode: &Episode, sessions: &[SessionState]) -> Left {
    let Some(s) = sessions.iter().find(|s| s.id == episode.id) else { return Left::Ended };
    if s.title != episode.title {
        return Left::Ended;
    }
    if s.dur_ms <= 0 {
        // Can't tell any more; wait for the title to change.
        return Left::Ms(FADE_MS * 60);
    }
    let ms = s.dur_ms - EPISODE_END_SLACK_MS - s.position_now();
    if ms <= 0 { Left::Ended } else { Left::Ms(ms) }
}

#[cfg(target_os = "macos")]
fn sleep_display() {
    if let Err(e) = std::process::Command::new("/usr/bin/pmset").arg("displaysleepnow").status() {
        eprintln!("couldn't sleep the display: {e}");
    }
}

#[cfg(windows)]
fn sleep_display() {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{HWND_BROADCAST, PostMessageW, SC_MONITORPOWER, WM_SYSCOMMAND};
    // Posted rather than sent: SendMessage to every window waits on any that hangs.
    // lParam 2 = monitor off.
    if let Err(e) = unsafe { PostMessageW(Some(HWND_BROADCAST), WM_SYSCOMMAND, WPARAM(SC_MONITORPOWER as usize), LPARAM(2)) } {
        eprintln!("couldn't sleep the display: {e}");
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn sleep_display() {}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::media::Source;

    fn session(id: &str, title: &str, pos_ms: i64, dur_ms: i64) -> SessionState {
        SessionState {
            id: id.into(),
            source: Source::Browser,
            app: "Netflix".into(),
            title: title.into(),
            subtitle: None,
            artwork: None,
            pos_ms,
            dur_ms,
            playing: false,
            at: now_ms(),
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
    fn fades_over_the_last_minute_in_ten_steps() {
        assert_eq!(fade_step(61_000), None);
        assert_eq!(fade_step(60_000), Some(1));
        assert_eq!(fade_step(54_001), Some(1));
        assert_eq!(fade_step(54_000), Some(2));
        assert_eq!(fade_step(6_000), Some(10));
        assert_eq!(fade_step(1), Some(10));
        assert_eq!(fade_step(-5), Some(10));
    }

    #[test]
    fn faded_levels_go_down_to_silence() {
        assert_eq!(faded_level(80, 1), 72);
        assert_eq!(faded_level(80, 5), 40);
        assert_eq!(faded_level(80, 10), 0);
        assert_eq!(faded_level(100, 0), 100);
    }

    #[test]
    fn episode_ends_near_its_end_or_when_the_title_changes() {
        let ep = Episode { id: "ext:1".into(), title: "S1:E3".into() };
        assert_eq!(left(&ep, &[session("ext:1", "S1:E3", 10_000, 60_000)]), Left::Ms(47_000));
        assert_eq!(left(&ep, &[session("ext:1", "S1:E3", 57_500, 60_000)]), Left::Ended);
        assert_eq!(left(&ep, &[session("ext:1", "S1:E4", 0, 60_000)]), Left::Ended);
        assert_eq!(left(&ep, &[session("ext:2", "S1:E3", 0, 60_000)]), Left::Ended);
    }

    #[test]
    fn state_frames() {
        let off = serde_json::to_string(&SleepState::default().msg()).unwrap();
        assert_eq!(off, r#"{"t":"sleep","ends_at":null}"#);
        let ep = serde_json::to_string(&SleepState { ends_at: Some(9), end_of_episode: true }.msg()).unwrap();
        assert_eq!(ep, r#"{"t":"sleep","ends_at":9,"end_of_episode":true}"#);
    }

    #[tokio::test]
    async fn timer_starts_and_cancels() {
        let timer = SleepTimer::new(Media::start(), Arc::new(watch::channel(None).0));
        let mut rx = timer.subscribe();
        assert!(timer.start(Plan::Minutes(0.0)).is_err());
        assert!(timer.start(Plan::EndOfEpisode(None)).is_err());
        timer.start(Plan::Minutes(30.0)).unwrap();
        let ends_at = rx.borrow_and_update().ends_at.unwrap();
        assert!((ends_at - now_ms() - 30 * 60_000).abs() < 1_000);
        timer.cancel();
        assert_eq!(*rx.borrow_and_update(), SleepState::default());
        assert!(timer.run.lock().unwrap().is_none());
    }
}
