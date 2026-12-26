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
    },
    Ping,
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
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(tag = "t", rename_all = "snake_case")]
pub enum HostMsg {
    Welcome {
        token: String,
        host: String,
        os: &'static str,
        /// Protocol version this agent speaks.
        v: u32,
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
}

pub const PROTOCOL_VERSION: u32 = 1;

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
    fn remote_duo_input_frames_still_parse() {
        let m: ClientMsg = serde_json::from_str(r#"{"t":"key","k":"space"}"#).unwrap();
        assert!(matches!(m, ClientMsg::Key { .. }));
    }
}
