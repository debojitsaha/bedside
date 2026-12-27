//! Fullscreen from the phone: the key press has to land in the player, so its
//! app (or browser tab) comes to the front first.

use crate::media::FrontTarget;
use crate::protocol::ClientMsg;

/// Raise the target app and return the key press that toggles fullscreen there.
pub fn prepare(target: &FrontTarget) -> ClientMsg {
    match target {
        FrontTarget::Browser(name) => {
            #[cfg(target_os = "macos")]
            if let Some(app) = name.as_deref().and_then(mac_browser_app) {
                activate(&["-a", app]);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = name;
            // Netflix, YouTube, Prime Video and Hotstar all use F.
            key("f", &[])
        }
        FrontTarget::App(id) => {
            let app = id.trim_start_matches("os:").split('#').next().unwrap_or_default();
            #[cfg(target_os = "macos")]
            {
                activate(&["-b", app]);
                if !is_browser(app) {
                    // The standard "Enter Full Screen" shortcut for Mac apps.
                    return key("f", &["ctrl", "cmd"]);
                }
            }
            let _ = app;
            key("f", &[])
        }
    }
}

fn key(k: &str, mods: &[&str]) -> ClientMsg {
    ClientMsg::Key { k: k.into(), mods: mods.iter().map(|m| m.to_string()).collect() }
}

#[cfg(target_os = "macos")]
fn activate(args: &[&str]) {
    if let Err(e) = std::process::Command::new("/usr/bin/open").args(args).status() {
        eprintln!("couldn't bring {args:?} forward: {e}");
    }
}

/// The extension reports the browser's brand; macOS knows it by app name.
#[cfg(target_os = "macos")]
fn mac_browser_app(brand: &str) -> Option<&'static str> {
    Some(match brand {
        "Google Chrome" => "Google Chrome",
        "Microsoft Edge" => "Microsoft Edge",
        "Brave" => "Brave Browser",
        "Chromium" => "Chromium",
        "Opera" => "Opera",
        "Firefox" => "Firefox",
        _ => return None,
    })
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn is_browser(bundle: &str) -> bool {
    let b = bundle.to_ascii_lowercase();
    ["chrome", "safari", "edgemac", "brave", "firefox", "chromium", "opera", "arc"].iter().any(|n| b.contains(n))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browsers_get_plain_f() {
        assert!(matches!(prepare(&FrontTarget::Browser(None)), ClientMsg::Key { ref k, ref mods } if k == "f" && mods.is_empty()));
        assert!(is_browser("com.google.Chrome"));
        assert!(!is_browser("org.videolan.vlc"));
    }
}
