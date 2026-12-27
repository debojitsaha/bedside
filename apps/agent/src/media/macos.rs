//! macOS: Now Playing through Apple's private MediaRemote framework.
//!
//! Since macOS 15.4 only Apple-signed processes may use MediaRemote, so we
//! run ungive/mediaremote-adapter (BSD-3-Clause) through `/usr/bin/perl`,
//! which still has access. See scripts/fetch-mediaremote-adapter.sh.
//!
//! Risk: Apple can close this route in any release. If it breaks, browser
//! sessions keep working through the extension.

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

use serde_json::{Map, Value};

use super::{OsMedia, Publish, SessionState, Source};
use crate::protocol::MediaAction;

/// MediaRemote command ids (MRMediaRemoteCommand).
const CMD_PLAY: u32 = 0;
const CMD_PAUSE: u32 = 1;
const CMD_TOGGLE: u32 = 2;
const CMD_NEXT: u32 = 4;
const CMD_PREV: u32 = 5;
const CMD_SEEK: u32 = 24;

pub struct NowPlaying {
    script: PathBuf,
    framework: PathBuf,
}

impl NowPlaying {
    pub fn start(publish: Publish) -> anyhow::Result<Self> {
        let dir = adapter_dir().ok_or_else(|| {
            anyhow::anyhow!("mediaremote-adapter not found; run scripts/fetch-mediaremote-adapter.sh or set BEDSIDE_MRA_DIR")
        })?;
        let script = dir.join("mediaremote-adapter.pl");
        let framework = dir.join("MediaRemoteAdapter.framework");
        let (s, f) = (script.clone(), framework.clone());
        thread::Builder::new().name("now-playing".into()).spawn(move || loop {
            if let Err(e) = stream(&s, &f, &publish) {
                eprintln!("now playing stream: {e:#}");
            }
            publish(Vec::new());
            thread::sleep(Duration::from_secs(3));
        })?;
        Ok(Self { script, framework })
    }

    fn run(&self, args: &[String]) -> anyhow::Result<()> {
        let out = Command::new("/usr/bin/perl")
            .arg(&self.script)
            .arg(&self.framework)
            .args(args)
            .output()?;
        if !out.status.success() {
            anyhow::bail!("adapter failed: {}", String::from_utf8_lossy(&out.stderr).trim());
        }
        Ok(())
    }
}

impl OsMedia for NowPlaying {
    fn command(&self, _session: &str, action: MediaAction, pos_ms: Option<i64>) -> anyhow::Result<()> {
        // MediaRemote only talks to the current Now Playing app, which is
        // the one session we report.
        let send = |id: u32| self.run(&["send".into(), id.to_string()]);
        match action {
            MediaAction::Play => send(CMD_PLAY),
            MediaAction::Pause => send(CMD_PAUSE),
            MediaAction::PlayPause => send(CMD_TOGGLE),
            MediaAction::Next => send(CMD_NEXT),
            MediaAction::Prev => send(CMD_PREV),
            MediaAction::SeekTo => self.run(&["seek".into(), (pos_ms.unwrap_or(0).max(0) * 1000).to_string()]),
            other => anyhow::bail!("{other:?} needs the browser extension"),
        }
    }
}

/// Where the script and framework live: $BEDSIDE_MRA_DIR, inside the app
/// bundle, next to the binary, or the repo's vendor folder in development.
fn adapter_dir() -> Option<PathBuf> {
    let has = |d: &Path| d.join("mediaremote-adapter.pl").is_file() && d.join("MediaRemoteAdapter.framework").is_dir();
    let mut candidates = Vec::new();
    if let Some(d) = std::env::var_os("BEDSIDE_MRA_DIR") {
        candidates.push(PathBuf::from(d));
    }
    if let Some(exe_dir) = std::env::current_exe().ok().and_then(|e| e.parent().map(Path::to_path_buf)) {
        candidates.push(exe_dir.join("../Resources/mediaremote-adapter"));
        candidates.push(exe_dir.join("mediaremote-adapter"));
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../vendor/mediaremote-adapter"));
    candidates.into_iter().find(|d| has(d))
}

/// Runs `stream` until the adapter exits, folding diffs into one state.
fn stream(script: &Path, framework: &Path, publish: &Publish) -> anyhow::Result<()> {
    let mut child = Command::new("/usr/bin/perl")
        .arg(script)
        .arg(framework)
        .args(["stream", "--micros", "--debounce=100"])
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()?;
    let stdout = child.stdout.take().ok_or_else(|| anyhow::anyhow!("no stdout"))?;
    let mut state = Map::new();
    for line in BufReader::new(stdout).lines() {
        let line = line?;
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        let Some(payload) = msg.get("payload").and_then(Value::as_object) else { continue };
        if msg.get("diff").and_then(Value::as_bool) != Some(true) {
            state.clear();
        }
        for (k, v) in payload {
            if v.is_null() {
                state.remove(k);
            } else {
                state.insert(k.clone(), v.clone());
            }
        }
        publish(to_session(&state).into_iter().collect());
    }
    let _ = child.wait();
    anyhow::bail!("adapter exited")
}

fn to_session(s: &Map<String, Value>) -> Option<SessionState> {
    let title = s.get("title")?.as_str()?.to_string();
    let bundle = s.get("parentApplicationBundleIdentifier").or_else(|| s.get("bundleIdentifier"))?.as_str()?.to_string();
    let num = |k: &str| s.get(k).and_then(Value::as_f64).unwrap_or(0.0);
    let enabled: Vec<u64> = s
        .get("supportedCommands")
        .and_then(Value::as_array)
        .map(|cmds| {
            cmds.iter()
                .filter(|c| c.get("enabled").and_then(Value::as_bool).unwrap_or(true))
                .filter_map(|c| c.get("id").and_then(Value::as_u64))
                .collect()
        })
        .unwrap_or_default();
    let has = |id: u32| enabled.is_empty() || enabled.contains(&(id as u64));
    let dur_ms = (num("durationMicros") / 1000.0) as i64;
    let mut caps = Vec::new();
    if has(CMD_TOGGLE) || has(CMD_PLAY) {
        caps.push("play_pause".to_string());
    }
    if has(CMD_NEXT) {
        caps.push("next".to_string());
    }
    if has(CMD_PREV) {
        caps.push("prev".to_string());
    }
    if dur_ms > 0 && has(CMD_SEEK) {
        caps.push("seek".to_string());
    }
    let artwork = match (s.get("artworkData").and_then(Value::as_str), s.get("artworkMimeType").and_then(Value::as_str)) {
        (Some(data), Some(mime)) if data.len() + mime.len() + 13 <= super::MAX_ARTWORK_URL => {
            Some(format!("data:{mime};base64,{data}"))
        }
        _ => None,
    };
    let at_us = num("timestampEpochMicros");
    Some(SessionState {
        id: format!("os:{bundle}"),
        source: Source::Os,
        app: friendly_app(&bundle),
        title,
        subtitle: s.get("artist").and_then(Value::as_str).map(str::to_string),
        artwork,
        pos_ms: (num("elapsedTimeMicros") / 1000.0) as i64,
        dur_ms,
        playing: is_playing(s),
        at: if at_us > 0.0 { (at_us / 1000.0) as i64 } else { super::now_ms() },
        caps,
        site: None,
        speed: None,
        audio_tracks: None,
        up_next: None,
        subtitles: None,
        fullscreen: None,
    })
}

/// The adapter's `playing` flag, or the playback rate when a player leaves
/// the flag out (some only report a rate), so the first read after the phone
/// connects is right rather than "paused" by default.
fn is_playing(s: &Map<String, Value>) -> bool {
    match s.get("playing").and_then(Value::as_bool) {
        Some(playing) => playing,
        None => s.get("playbackRate").and_then(Value::as_f64).is_some_and(|rate| rate > 0.0),
    }
}

fn friendly_app(bundle: &str) -> String {
    let known = [
        ("com.google.Chrome", "Google Chrome"),
        ("com.microsoft.edgemac", "Microsoft Edge"),
        ("org.mozilla.firefox", "Firefox"),
        ("com.brave.Browser", "Brave"),
        ("com.apple.Safari", "Safari"),
        ("com.apple.WebKit.GPU", "Safari"),
        ("com.spotify.client", "Spotify"),
        ("com.apple.Music", "Music"),
        ("com.apple.TV", "TV"),
        ("org.videolan.vlc", "VLC"),
        ("com.colliderli.iina", "IINA"),
    ];
    known
        .iter()
        .find(|(b, _)| *b == bundle)
        .map(|(_, n)| n.to_string())
        .unwrap_or_else(|| bundle.rsplit('.').next().unwrap_or(bundle).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_adapter_payload() {
        let v: Value = serde_json::from_str(
            r#"{"title":"Song","artist":"Band","bundleIdentifier":"com.spotify.client","playing":true,
                "durationMicros":200000000,"elapsedTimeMicros":5000000,"timestampEpochMicros":1700000000000000,
                "supportedCommands":[{"id":2,"enabled":true},{"id":4,"enabled":true},{"id":24,"enabled":true}]}"#,
        )
        .unwrap();
        let s = to_session(v.as_object().unwrap()).unwrap();
        assert_eq!(s.app, "Spotify");
        assert_eq!(s.pos_ms, 5000);
        assert_eq!(s.caps, ["play_pause", "next", "seek"]);
        assert_eq!(s.artwork, None);
        assert!(s.playing);
    }

    #[test]
    fn playing_falls_back_to_the_rate() {
        let mut m = Map::new();
        m.insert("title".into(), "t".into());
        m.insert("bundleIdentifier".into(), "com.google.Chrome".into());
        assert!(!to_session(&m).unwrap().playing);
        m.insert("playbackRate".into(), 1.0.into());
        assert!(to_session(&m).unwrap().playing);
        m.insert("playing".into(), false.into());
        assert!(!to_session(&m).unwrap().playing);
    }

    #[test]
    fn artwork_becomes_a_data_url_unless_huge() {
        let mut m = Map::new();
        m.insert("title".into(), "t".into());
        m.insert("bundleIdentifier".into(), "com.apple.Music".into());
        m.insert("artworkMimeType".into(), "image/jpeg".into());
        m.insert("artworkData".into(), "AAAA".into());
        assert_eq!(to_session(&m).unwrap().artwork.as_deref(), Some("data:image/jpeg;base64,AAAA"));
        m.insert("artworkData".into(), "A".repeat(super::super::MAX_ARTWORK_URL).into());
        assert_eq!(to_session(&m).unwrap().artwork, None);
    }
}
