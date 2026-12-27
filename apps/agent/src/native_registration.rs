//! Registers this binary as the Native Messaging host for the bedside
//! extension in Chrome, Edge, Brave and Firefox, for the current user, every time the
//! agent starts. That way the extension works without a setup script, and
//! keeps working if the app moves.

use std::path::{Path, PathBuf};

pub const HOST_NAME: &str = "com.bedside.agent";
/// Fixed by the public key in apps/extension/static/manifest.json.
pub const EXTENSION_ID: &str = "bealmpllgnaialbgagbpdhkheeanjifi";
/// The Firefox add-on id, set in apps/extension/build.mjs.
pub const FIREFOX_ID: &str = "bedside@debojitsaha.github.io";

/// Chrome-family browsers allow the extension by origin, Firefox by add-on id.
fn manifest(exe: &Path, firefox: bool) -> String {
    let mut m = serde_json::json!({
        "name": HOST_NAME,
        "description": "bedside agent bridge",
        "path": exe,
        "type": "stdio",
    });
    if firefox {
        m["allowed_extensions"] = serde_json::json!([FIREFOX_ID]);
    } else {
        m["allowed_origins"] = serde_json::json!([format!("chrome-extension://{EXTENSION_ID}/")]);
    }
    serde_json::to_string_pretty(&m).unwrap_or_default()
}

/// Writes `contents` to `path` unless it's already there. Returns whether it wrote.
fn write_if_changed(path: &Path, contents: &str) -> std::io::Result<bool> {
    if std::fs::read_to_string(path).is_ok_and(|old| old == contents) {
        return Ok(false);
    }
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(path, contents)?;
    Ok(true)
}

/// Native messaging folders, each with whether it's Firefox's: only browsers
/// that are installed get a manifest.
#[cfg(not(windows))]
fn host_dirs() -> Vec<(PathBuf, bool)> {
    let Some(home) = dirs::home_dir() else { return Vec::new() };
    let mac = cfg!(target_os = "macos");
    let roots: &[&str] = if mac {
        &[
            "Library/Application Support/Google/Chrome",
            "Library/Application Support/Microsoft Edge",
            "Library/Application Support/BraveSoftware/Brave-Browser",
            "Library/Application Support/Chromium",
        ]
    } else {
        &[".config/google-chrome", ".config/microsoft-edge", ".config/BraveSoftware/Brave-Browser", ".config/chromium"]
    };
    let mut dirs: Vec<(PathBuf, bool)> = roots
        .iter()
        .map(|r| home.join(r))
        .filter(|d| d.is_dir())
        .map(|d| (d.join("NativeMessagingHosts"), false))
        .collect();
    // Firefox reads one folder for all its profiles, outside its own.
    let (firefox, hosts) = if mac {
        ("Library/Application Support/Firefox", "Library/Application Support/Mozilla/NativeMessagingHosts")
    } else {
        (".mozilla/firefox", ".mozilla/native-messaging-hosts")
    };
    if home.join(firefox).is_dir() {
        dirs.push((home.join(hosts), true));
    }
    dirs
}

#[cfg(not(windows))]
pub fn ensure() -> anyhow::Result<()> {
    let exe = std::env::current_exe()?;
    for (dir, firefox) in host_dirs() {
        let path = dir.join(format!("{HOST_NAME}.json"));
        if write_if_changed(&path, &manifest(&exe, firefox))? {
            eprintln!("registered the browser bridge in {}", path.display());
        }
    }
    Ok(())
}

#[cfg(windows)]
pub fn ensure() -> anyhow::Result<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let exe = std::env::current_exe()?;
    let dir = crate::identity::config_dir();
    let chrome: PathBuf = dir.join(format!("{HOST_NAME}.json"));
    let firefox: PathBuf = dir.join(format!("{HOST_NAME}.firefox.json"));
    write_if_changed(&chrome, &manifest(&exe, false))?;
    write_if_changed(&firefox, &manifest(&exe, true))?;
    for (browser, path) in [
        (r"Google\Chrome", &chrome),
        (r"Microsoft\Edge", &chrome),
        (r"BraveSoftware\Brave-Browser", &chrome),
        (r"Chromium", &chrome),
        (r"Mozilla", &firefox),
    ] {
        let key = format!(r"HKCU\Software\{browser}\NativeMessagingHosts\{HOST_NAME}");
        let status = std::process::Command::new("reg")
            .args(["add", &key, "/ve", "/t", "REG_SZ", "/d"])
            .arg(path)
            .arg("/f")
            .creation_flags(CREATE_NO_WINDOW)
            .output()?;
        if !status.status.success() {
            eprintln!("couldn't register the browser bridge for {browser}");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn manifest_names_the_extension() {
        let m = super::manifest(std::path::Path::new("/opt/bedside-agent"), false);
        assert!(m.contains("chrome-extension://bealmpllgnaialbgagbpdhkheeanjifi/"));
        assert!(m.contains("/opt/bedside-agent"));
        assert!(!m.contains("allowed_extensions"));
    }

    #[test]
    fn firefox_manifest_names_the_add_on() {
        let m: serde_json::Value =
            serde_json::from_str(&super::manifest(std::path::Path::new("/opt/bedside-agent"), true)).unwrap();
        assert_eq!(m["allowed_extensions"], serde_json::json!(["bedside@debojitsaha.github.io"]));
        assert!(m.get("allowed_origins").is_none());
    }
}
