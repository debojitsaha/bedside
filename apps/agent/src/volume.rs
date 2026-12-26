//! The computer's output volume: read it, change it in the same 1/16 steps
//! as the volume keys, mute it. All calls block; run them off the runtime.

use crate::protocol::VolumeAction;

/// One press of the volume keys: 1/16 of the range.
const STEP: f64 = 6.25;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Volume {
    /// 0..=100.
    pub level: u8,
    pub muted: bool,
}

/// Whether this OS lets us read and set the volume.
pub const SUPPORTED: bool = cfg!(any(target_os = "macos", windows));

/// What `action` makes of `current`. Turning it up also unmutes, like the keys.
pub fn apply(current: Volume, action: VolumeAction, level: Option<f64>) -> Volume {
    let clamp = |l: f64| l.round().clamp(0.0, 100.0) as u8;
    match action {
        VolumeAction::Up => Volume { level: clamp(current.level as f64 + STEP), muted: false },
        VolumeAction::Down => Volume { level: clamp(current.level as f64 - STEP), ..current },
        VolumeAction::Mute => Volume { muted: !current.muted, ..current },
        VolumeAction::Set => match level {
            Some(l) => Volume { level: clamp(l), muted: false },
            None => current,
        },
    }
}

/// Reads the volume, applies `action` and returns what the OS reports after.
pub fn change(action: VolumeAction, level: Option<f64>) -> anyhow::Result<Volume> {
    let current = read()?;
    write(apply(current, action, level))?;
    read()
}

#[cfg(target_os = "macos")]
pub fn read() -> anyhow::Result<Volume> {
    let out = osascript(&[
        "set s to get volume settings",
        "return (output volume of s as text) & \",\" & (output muted of s as text)",
    ])?;
    parse_mac(&out).ok_or_else(|| anyhow::anyhow!("this Mac's sound output has no volume control"))
}

#[cfg(target_os = "macos")]
pub fn write(v: Volume) -> anyhow::Result<()> {
    let set_level = format!("set volume output volume {}", v.level);
    let set_muted = format!("set volume output muted {}", v.muted);
    osascript(&[&set_level, &set_muted]).map(|_| ())
}

#[cfg(target_os = "macos")]
fn osascript(lines: &[&str]) -> anyhow::Result<String> {
    let mut cmd = std::process::Command::new("/usr/bin/osascript");
    for l in lines {
        cmd.args(["-e", l]);
    }
    let out = cmd.output()?;
    if !out.status.success() {
        anyhow::bail!("couldn't change the volume: {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// "50,false" -> 50 %, not muted. AirPlay and HDMI outputs say "missing value".
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn parse_mac(out: &str) -> Option<Volume> {
    let (level, muted) = out.trim().split_once(',')?;
    Some(Volume { level: level.trim().parse::<f64>().ok()?.round().clamp(0.0, 100.0) as u8, muted: muted.trim() == "true" })
}

#[cfg(windows)]
mod win {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender};
    use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx};

    /// The default output device's volume control. COM is set up on every
    /// call because these run on whichever blocking thread tokio picks.
    pub fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
        unsafe {
            // S_FALSE (already set up on this thread) is fine too.
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
            device.Activate(CLSCTX_ALL, None)
        }
    }
}

#[cfg(windows)]
pub fn read() -> anyhow::Result<Volume> {
    let ep = win::endpoint()?;
    let (scalar, muted) = unsafe { (ep.GetMasterVolumeLevelScalar()?, ep.GetMute()?.as_bool()) };
    Ok(Volume { level: (scalar * 100.0).round().clamp(0.0, 100.0) as u8, muted })
}

#[cfg(windows)]
pub fn write(v: Volume) -> anyhow::Result<()> {
    let ep = win::endpoint()?;
    unsafe {
        ep.SetMasterVolumeLevelScalar(v.level as f32 / 100.0, std::ptr::null())?;
        ep.SetMute(v.muted, std::ptr::null())?;
    }
    Ok(())
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn read() -> anyhow::Result<Volume> {
    anyhow::bail!("volume control isn't supported on this computer")
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn write(_v: Volume) -> anyhow::Result<()> {
    anyhow::bail!("volume control isn't supported on this computer")
}

#[cfg(test)]
mod tests {
    use super::*;

    const HALF: Volume = Volume { level: 50, muted: false };

    #[test]
    fn steps_like_the_volume_keys() {
        assert_eq!(apply(HALF, VolumeAction::Up, None).level, 56);
        assert_eq!(apply(HALF, VolumeAction::Down, None).level, 44);
        assert_eq!(apply(Volume { level: 98, muted: false }, VolumeAction::Up, None).level, 100);
        assert_eq!(apply(Volume { level: 3, muted: false }, VolumeAction::Down, None).level, 0);
        assert!(!apply(Volume { level: 10, muted: true }, VolumeAction::Up, None).muted);
        assert!(apply(Volume { level: 10, muted: true }, VolumeAction::Down, None).muted);
    }

    #[test]
    fn mute_toggles_and_set_clamps() {
        assert_eq!(apply(HALF, VolumeAction::Mute, None), Volume { level: 50, muted: true });
        assert_eq!(apply(HALF, VolumeAction::Set, Some(140.0)).level, 100);
        assert_eq!(apply(HALF, VolumeAction::Set, Some(-3.0)).level, 0);
        assert_eq!(apply(HALF, VolumeAction::Set, None), HALF);
    }

    #[test]
    fn reads_osascript_output() {
        assert_eq!(parse_mac("31,true\n"), Some(Volume { level: 31, muted: true }));
        assert_eq!(parse_mac("missing value,false"), None);
    }
}
