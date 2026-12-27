//! The computer's output volume: read it, change it in the same 1/16 steps
//! as the volume keys, mute it. `read`, `set` and `write` block; phones go
//! through `Worker`, which runs them on its own thread.

use std::time::{Duration, Instant};

use tokio::sync::mpsc;

use crate::protocol::{HostMsg, VolumeAction};
use crate::sleep::VolumeState;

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

/// What a run of changes makes of `current`, applied in order.
fn settle(current: Volume, changes: &[(VolumeAction, Option<f64>)]) -> Volume {
    changes.iter().fold(current, |v, &(action, level)| apply(v, action, level))
}

/// Within this long of our last change, a step starts from the level we set
/// rather than asking the OS again (one osascript instead of two on a Mac).
const FRESH: Duration = Duration::from_secs(2);

/// Where a request's error goes: the connection that asked.
pub type Reply = mpsc::UnboundedSender<HostMsg>;

struct Request {
    /// None just re-reads the volume.
    change: Option<(VolumeAction, Option<f64>)>,
    reply: Option<Reply>,
}

/// Changes the volume on its own thread, so a slow OS call never holds up a
/// connection. Requests that pile up while one runs are folded into a single
/// change, and every phone hears the result through the shared `VolumeState`.
#[derive(Clone)]
pub struct Worker(mpsc::UnboundedSender<Request>);

impl Worker {
    pub fn start(state: VolumeState) -> anyhow::Result<Self> {
        Self::start_with(state, Os)
    }

    fn start_with(state: VolumeState, backend: impl Backend) -> anyhow::Result<Self> {
        let (tx, rx) = mpsc::unbounded_channel();
        std::thread::Builder::new().name("volume".into()).spawn(move || work(rx, &state, &backend))?;
        Ok(Self(tx))
    }

    pub fn change(&self, action: VolumeAction, level: Option<f64>, reply: Reply) {
        let _ = self.0.send(Request { change: Some((action, level)), reply: Some(reply) });
    }

    /// Reads the volume again and tells every phone.
    pub fn refresh(&self) {
        let _ = self.0.send(Request { change: None, reply: None });
    }
}

trait Backend: Send + 'static {
    fn read(&self) -> anyhow::Result<Volume>;
    /// Sets `v` and returns what the OS reports after.
    fn set(&self, v: Volume) -> anyhow::Result<Volume>;
}

struct Os;

impl Backend for Os {
    fn read(&self) -> anyhow::Result<Volume> {
        read()
    }

    fn set(&self, v: Volume) -> anyhow::Result<Volume> {
        set(v)
    }
}

fn work(mut rx: mpsc::UnboundedReceiver<Request>, state: &VolumeState, backend: &impl Backend) {
    let mut last_set: Option<Instant> = None;
    while let Some(first) = rx.blocking_recv() {
        let mut batch = vec![first];
        while let Ok(more) = rx.try_recv() {
            batch.push(more);
        }
        let changes: Vec<_> = batch.iter().filter_map(|r| r.change).collect();
        let result = (|| {
            let known = *state.borrow();
            let base = match known {
                Some(v) if !changes.is_empty() && last_set.is_some_and(|t| t.elapsed() < FRESH) => v,
                _ => backend.read()?,
            };
            if changes.is_empty() { Ok(base) } else { backend.set(settle(base, &changes)) }
        })();
        match result {
            Ok(v) => {
                if !changes.is_empty() {
                    last_set = Some(Instant::now());
                }
                state.send_replace(Some(v));
            }
            Err(e) => {
                last_set = None;
                let mut told: Vec<&Reply> = Vec::new();
                for reply in batch.iter().filter_map(|r| r.reply.as_ref()) {
                    if !told.iter().any(|t| t.same_channel(reply)) {
                        let _ = reply.send(HostMsg::Error { msg: e.to_string(), code: Some("volume") });
                        told.push(reply);
                    }
                }
            }
        }
    }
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
    set(v).map(|_| ())
}

/// Sets and reads back in one osascript: each launch costs 100 ms or more.
#[cfg(target_os = "macos")]
pub fn set(v: Volume) -> anyhow::Result<Volume> {
    let set_level = format!("set volume output volume {}", v.level);
    let set_muted = format!("set volume output muted {}", v.muted);
    let out = osascript(&[
        &set_level,
        &set_muted,
        "set s to get volume settings",
        "return (output volume of s as text) & \",\" & (output muted of s as text)",
    ])?;
    parse_mac(&out).ok_or_else(|| anyhow::anyhow!("this Mac's sound output has no volume control"))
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

#[cfg(windows)]
pub fn set(v: Volume) -> anyhow::Result<Volume> {
    write(v)?;
    read()
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn read() -> anyhow::Result<Volume> {
    anyhow::bail!("volume control isn't supported on this computer")
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn write(_v: Volume) -> anyhow::Result<()> {
    anyhow::bail!("volume control isn't supported on this computer")
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn set(_v: Volume) -> anyhow::Result<Volume> {
    anyhow::bail!("volume control isn't supported on this computer")
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use tokio::sync::watch;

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
    fn a_run_of_changes_settles_in_order() {
        let steps = [(VolumeAction::Down, None); 3];
        assert_eq!(settle(HALF, &steps).level, 32);
        assert_eq!(settle(HALF, &[(VolumeAction::Down, None), (VolumeAction::Set, Some(70.0))]).level, 70);
        assert_eq!(settle(HALF, &[(VolumeAction::Mute, None), (VolumeAction::Mute, None)]), HALF);
    }

    /// An OS that takes 100 ms per call, like an osascript launch.
    struct Slow {
        now: Arc<Mutex<Volume>>,
        /// (reads, sets)
        calls: Arc<Mutex<(u32, u32)>>,
        fail: bool,
    }

    impl Backend for Slow {
        fn read(&self) -> anyhow::Result<Volume> {
            std::thread::sleep(Duration::from_millis(100));
            self.calls.lock().unwrap().0 += 1;
            Ok(*self.now.lock().unwrap())
        }

        fn set(&self, v: Volume) -> anyhow::Result<Volume> {
            std::thread::sleep(Duration::from_millis(100));
            self.calls.lock().unwrap().1 += 1;
            if self.fail {
                anyhow::bail!("no volume control");
            }
            *self.now.lock().unwrap() = v;
            Ok(v)
        }
    }

    fn slow(level: u8, fail: bool) -> (Slow, Arc<Mutex<(u32, u32)>>) {
        let calls = Arc::new(Mutex::new((0, 0)));
        (Slow { now: Arc::new(Mutex::new(Volume { level, muted: false })), calls: calls.clone(), fail }, calls)
    }

    #[test]
    fn a_burst_of_steps_becomes_one_or_two_changes() {
        let state: VolumeState = Arc::new(watch::channel(None).0);
        let (backend, calls) = slow(100, false);
        let worker = Worker::start_with(state.clone(), backend).unwrap();
        let (reply, mut errors) = mpsc::unbounded_channel();
        let sent = Instant::now();
        for _ in 0..10 {
            worker.change(VolumeAction::Down, None, reply.clone());
        }
        assert!(sent.elapsed() < Duration::from_millis(20), "asking must not wait for the OS");
        let deadline = Instant::now() + Duration::from_secs(3);
        // 100 -> 94 -> 88 -> ... -> 40, one 1/16 step per press.
        while *state.borrow() != Some(Volume { level: 40, muted: false }) {
            assert!(Instant::now() < deadline, "volume never settled: {:?}", *state.borrow());
            std::thread::sleep(Duration::from_millis(10));
        }
        let (reads, sets) = *calls.lock().unwrap();
        assert_eq!(reads, 1);
        assert!((1..=2).contains(&sets), "10 presses took {sets} OS calls");
        assert!(errors.try_recv().is_err());
        // Another press soon after starts from the level we set: no read.
        worker.change(VolumeAction::Up, None, reply);
        while *state.borrow() != Some(Volume { level: 46, muted: false }) {
            assert!(Instant::now() < deadline, "volume never settled: {:?}", *state.borrow());
            std::thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(calls.lock().unwrap().0, 1);
    }

    #[test]
    fn a_failure_reaches_each_asking_connection_once() {
        let state: VolumeState = Arc::new(watch::channel(None).0);
        let (backend, _) = slow(50, true);
        let worker = Worker::start_with(state.clone(), backend).unwrap();
        let (a, mut a_errors) = mpsc::unbounded_channel();
        let (b, mut b_errors) = mpsc::unbounded_channel();
        worker.change(VolumeAction::Up, None, a.clone());
        worker.change(VolumeAction::Up, None, a);
        worker.change(VolumeAction::Down, None, b);
        std::thread::sleep(Duration::from_millis(700));
        let count = |rx: &mut mpsc::UnboundedReceiver<HostMsg>| std::iter::from_fn(|| rx.try_recv().ok()).count();
        // The first press may fail alone before the other two arrive.
        assert!((1..=2).contains(&count(&mut a_errors)));
        assert_eq!(count(&mut b_errors), 1);
        assert_eq!(*state.borrow(), None);
    }

    #[test]
    fn reads_osascript_output() {
        assert_eq!(parse_mac("31,true\n"), Some(Volume { level: 31, muted: true }));
        assert_eq!(parse_mac("missing value,false"), None);
    }
}
