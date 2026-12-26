//! Registers this binary as the Native Messaging host for the bedside
//! extension in Chrome, Edge and Brave, for the current user, every time the
//! agent starts. That way the extension works without a setup script, and
//! keeps working if the app moves.

use std::path::{Path, PathBuf};

pub const HOST_NAME: &str = "com.bedside.agent";
/// Fixed by the public key in apps/extension/static/manifest.json.
pub const EXTENSION_ID: &str = "bealmpllgnaialbgagbpdhkheeanjifi";

fn manifest(exe: &Path) -> String {
    let m = serde_json::json!({
        "name": HOST_NAME,
        "description": "bedside agent bridge",
        "path": exe,
        "type": "stdio",
        "allowed_origins": [format!("chrome-extension://{EXTENSION_ID}/")],
    });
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

/// Browser profile roots: only browsers that are installed get a manifest.
#[cfg(not(windows))]
fn browser_dirs() -> Vec<PathBuf> {
    let Some(home) = dirs::home_dir() else { return Vec::new() };
    let roots: &[&str] = if cfg!(target_os = "macos") {
        &[
            "Library/Application Support/Google/Chrome",
            "Library/Application Support/Microsoft Edge",
            "Library/Application Support/BraveSoftware/Brave-Browser",
            "Library/Application Support/Chromium",
        ]
    } else {
        &[".config/google-chrome", ".config/microsoft-edge", ".config/BraveSoftware/Brave-Browser", ".config/chromium"]
    };
    roots.iter().map(|r| home.join(r)).filter(|d| d.is_dir()).collect()
}

#[cfg(not(windows))]
pub fn ensure() -> anyhow::Result<()> {
    let exe = std::env::current_exe()?;
    let contents = manifest(&exe);
    for dir in browser_dirs() {
        let path = dir.join("NativeMessagingHosts").join(format!("{HOST_NAME}.json"));
        if write_if_changed(&path, &contents)? {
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
    let path: PathBuf = crate::identity::config_dir().join(format!("{HOST_NAME}.json"));
    write_if_changed(&path, &manifest(&exe))?;
    for browser in [r"Google\Chrome", r"Microsoft\Edge", r"BraveSoftware\Brave-Browser", r"Chromium"] {
        let key = format!(r"HKCU\Software\{browser}\NativeMessagingHosts\{HOST_NAME}");
        let status = std::process::Command::new("reg")
            .args(["add", &key, "/ve", "/t", "REG_SZ", "/d"])
            .arg(&path)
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
        let m = super::manifest(std::path::Path::new("/opt/bedside-agent"));
        assert!(m.contains("chrome-extension://bealmpllgnaialbgagbpdhkheeanjifi/"));
        assert!(m.contains("/opt/bedside-agent"));
    }
}
