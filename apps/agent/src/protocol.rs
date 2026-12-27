// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside: media frames
// added, screen view / fit / files removed.

//! Wire protocol: JSON text frames over a WebSocket, tagged by `t`.
//! See /docs/PROTOCOL.md for the human-readable spec, and
//! /packages/protocol for the matching TypeScript (zod) schemas.

use serde::{Deserialize, Serialize};

use crate::media::SessionState;

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "snake_case")]
pub enum ClientMsg {
    /// First frame on every connection. Send `pin` to pair, `token` to reconnect.
    Hello {
        name: String,
        pin: Option<String>,
        token: Option<String>,
        /// Highest protocol version the phone speaks.
        #[serde(default)]
        v: Option<u32>,
    },
    /// Relative pointer motion in points.
    Move { dx: f64, dy: f64 },
    /// Full click(s). `n` = 2 for double click.
    Click {
        #[serde(default)]
        b: MouseButton,
        #[serde(default = "one")]
        n: u8,
    },
    /// Press or release a button, used for drag.
    Button {
        #[serde(default)]
        b: MouseButton,
        down: bool,
    },
    /// Scroll in points. Positive dy reveals content below, positive dx content to the right.
    Scroll { dx: f64, dy: f64 },
    /// Type a string of text.
    Text { s: String },
    /// Press a named key, optionally with modifiers held.
    Key {
        k: String,
        #[serde(default)]
        mods: Vec<String>,
    },
    /// Control one media session from the last `state` frame.
    Media {
        session: String,
        action: MediaAction,
        /// `seek_to`: absolute position.
        #[serde(default)]
        pos_ms: Option<i64>,
        /// `seek_by`: relative jump, negative goes back.
        #[serde(default)]
        delta_ms: Option<i64>,
        /// `set_speed` (number), `set_audio` and `play_item` (string id).
        #[serde(default)]
        value: Option<MediaValue>,
    },
    Ping,
    /// System volume. `set` takes `level` 0..100.
    Volume {
        action: VolumeAction,
        #[serde(default)]
        level: Option<f64>,
    },
    /// Sleep timer: `minutes` from now, or `end_of_episode` of `session`, or `cancel`.
    Sleep {
        #[serde(default)]
        minutes: Option<f64>,
        #[serde(default)]
        end_of_episode: Option<bool>,
        #[serde(default)]
        session: Option<String>,
        #[serde(default)]
        cancel: Option<bool>,
    },
    /// Open a site's search (its home page when `query` is empty) in the default browser.
    Open {
        site: Site,
        #[serde(default)]
        query: Option<String>,
    },
}

/// The argument of a media action, passed through to the extension as is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum MediaValue {
    Number(f64),
    Text(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VolumeAction {
    Up,
    Down,
    Mute,
    Set,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Site {
    Netflix,
    Youtube,
    Prime,
    Hotstar,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaAction {
    Play,
    Pause,
    PlayPause,
    Next,
    Prev,
    SeekTo,
    SeekBy,
    /// Browser sessions only (see each session's `caps`).
    SkipIntro,
    NextEpisode,
    ToggleSubtitles,
    /// Bring the player's app or tab to the front and toggle fullscreen.
    Fullscreen,
    /// `value`: playback rate, e.g. 1.25.
    SetSpeed,
    /// `value`: an audio track id.
    SetAudio,
    /// `value`: an up next item id.
    PlayItem,
}

impl MediaAction {
    /// The `caps` name a session advertises for this action.
    pub fn cap(self) -> &'static str {
        match self {
            MediaAction::Play | MediaAction::Pause | MediaAction::PlayPause => "play_pause",
            MediaAction::Next => "next",
            MediaAction::Prev => "prev",
            MediaAction::SeekTo | MediaAction::SeekBy => "seek",
            MediaAction::SkipIntro => "skip_intro",
            MediaAction::NextEpisode => "next_episode",
            MediaAction::ToggleSubtitles => "subtitles",
            MediaAction::Fullscreen => "fullscreen",
            MediaAction::SetSpeed => "speed",
            MediaAction::SetAudio => "audio",
            MediaAction::PlayItem => "up_next",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "t", rename_all = "snake_case")]
pub enum HostMsg {
    Welcome {
        token: String,
        host: String,
        os: &'static str,
        /// Protocol version this agent speaks.
        v: u32,
        /// MAC addresses for Wake-on-LAN, "aa:bb:cc:dd:ee:ff".
        #[serde(skip_serializing_if = "Option::is_none")]
        macs: Option<Vec<String>>,
        /// Optional agent features: volume, sleep, open, trackpad.
        #[serde(skip_serializing_if = "Option::is_none")]
        features: Option<Vec<&'static str>>,
    },
    /// Everything playing right now. Sent after `welcome` and on every change.
    /// Positions are as of `at` (epoch ms); phones extrapolate while `playing`.
    State { sessions: Vec<SessionState> },
    Error {
        msg: String,
        /// Set when retrying with a PIN won't help: "busy" means this
        /// computer already has as many devices connected as it allows.
        #[serde(skip_serializing_if = "Option::is_none")]
        code: Option<&'static str>,
    },
    Pong,
    /// System volume, sent on connect and after every change.
    Volume { level: u8, muted: bool },
    /// Sleep timer state; `ends_at` (epoch ms) is null when no timer runs.
    Sleep {
        ends_at: Option<i64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        end_of_episode: Option<bool>,
    },
    /// Whether the browser extension is connected to this agent.
    Extension {
        connected: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        browser: Option<String>,
    },
}

pub const PROTOCOL_VERSION: u32 = 1;

/// Code both sides show so a person can confirm the certificate: the first
/// 16 hex digits (64 bits) of its fingerprint, "7F3A-91C2-DEAD-BEEF".
/// 64 bits keeps a forged certificate with the same code out of reach.
pub fn match_code(fp: &str) -> String {
    let hex: String = fp.chars().filter(char::is_ascii_hexdigit).take(16).collect::<String>().to_ascii_uppercase();
    if hex.len() == 16 {
        format!("{}-{}-{}-{}", &hex[..4], &hex[4..8], &hex[8..12], &hex[12..])
    } else {
        String::new()
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MouseButton {
    #[default]
    Left,
    Right,
    Middle,
}

fn one() -> u8 {
    1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn media_frame_parses() {
        let m: ClientMsg =
            serde_json::from_str(r#"{"t":"media","session":"ext:12","action":"seek_by","delta_ms":-10000}"#).unwrap();
        match m {
            ClientMsg::Media { session, action, delta_ms, .. } => {
                assert_eq!(session, "ext:12");
                assert_eq!(action, MediaAction::SeekBy);
                assert_eq!(delta_ms, Some(-10000));
            }
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn match_code_matches_the_phone() {
        assert_eq!(match_code("7f3a91c2deadbeef0011"), "7F3A-91C2-DEAD-BEEF");
        assert_eq!(match_code("7F:3A:91:C2:DE:AD:BE:EF:00"), "7F3A-91C2-DEAD-BEEF");
        assert_eq!(match_code("7f3a91c2"), "");
        assert_eq!(match_code("abc"), "");
    }

    #[test]
    fn phase_2_and_3_frames_parse() {
        let m: ClientMsg = serde_json::from_str(r#"{"t":"volume","action":"set","level":40}"#).unwrap();
        assert!(matches!(m, ClientMsg::Volume { action: VolumeAction::Set, level: Some(l) } if l == 40.0));
        let m: ClientMsg = serde_json::from_str(r#"{"t":"volume","action":"mute"}"#).unwrap();
        assert!(matches!(m, ClientMsg::Volume { action: VolumeAction::Mute, level: None }));
        let m: ClientMsg = serde_json::from_str(r#"{"t":"sleep","minutes":30}"#).unwrap();
        assert!(matches!(m, ClientMsg::Sleep { minutes: Some(30.0), end_of_episode: None, cancel: None, .. }));
        let m: ClientMsg =
            serde_json::from_str(r#"{"t":"sleep","end_of_episode":true,"session":"ext:4"}"#).unwrap();
        assert!(matches!(m, ClientMsg::Sleep { end_of_episode: Some(true), session: Some(ref s), .. } if s == "ext:4"));
        let m: ClientMsg = serde_json::from_str(r#"{"t":"open","site":"youtube","query":"lofi"}"#).unwrap();
        assert!(matches!(m, ClientMsg::Open { site: Site::Youtube, query: Some(ref q) } if q == "lofi"));
        let m: ClientMsg =
            serde_json::from_str(r#"{"t":"media","session":"ext:1","action":"set_speed","value":1.25}"#).unwrap();
        assert!(matches!(m, ClientMsg::Media { action: MediaAction::SetSpeed, value: Some(MediaValue::Number(v)), .. } if v == 1.25));
        let m: ClientMsg =
            serde_json::from_str(r#"{"t":"media","session":"ext:1","action":"set_audio","value":"en"}"#).unwrap();
        assert!(matches!(m, ClientMsg::Media { action: MediaAction::SetAudio, value: Some(MediaValue::Text(ref v)), .. } if v == "en"));
    }

    #[test]
    fn new_host_frames_serialize_like_the_contract() {
        let j = |m: HostMsg| serde_json::to_string(&m).unwrap();
        assert_eq!(j(HostMsg::Volume { level: 50, muted: false }), r#"{"t":"volume","level":50,"muted":false}"#);
        assert_eq!(j(HostMsg::Sleep { ends_at: None, end_of_episode: None }), r#"{"t":"sleep","ends_at":null}"#);
        assert_eq!(
            j(HostMsg::Sleep { ends_at: Some(5), end_of_episode: Some(true) }),
            r#"{"t":"sleep","ends_at":5,"end_of_episode":true}"#
        );
        assert_eq!(
            j(HostMsg::Extension { connected: true, browser: Some("Google Chrome".into()) }),
            r#"{"t":"extension","connected":true,"browser":"Google Chrome"}"#
        );
        assert_eq!(j(HostMsg::Extension { connected: false, browser: None }), r#"{"t":"extension","connected":false}"#);
        let welcome = j(HostMsg::Welcome {
            token: "t".into(),
            host: "h".into(),
            os: "macos",
            v: 1,
            macs: Some(vec!["aa:bb:cc:dd:ee:ff".into()]),
            features: Some(vec!["volume"]),
        });
        assert_eq!(
            welcome,
            r#"{"t":"welcome","token":"t","host":"h","os":"macos","v":1,"macs":["aa:bb:cc:dd:ee:ff"],"features":["volume"]}"#
        );
        let old = j(HostMsg::Welcome { token: "t".into(), host: "h".into(), os: "windows", v: 1, macs: None, features: None });
        assert_eq!(old, r#"{"t":"welcome","token":"t","host":"h","os":"windows","v":1}"#);
    }

    #[test]
    fn remote_duo_input_frames_still_parse() {
        let m: ClientMsg = serde_json::from_str(r#"{"t":"key","k":"space"}"#).unwrap();
        assert!(matches!(m, ClientMsg::Key { .. }));
    }
}
