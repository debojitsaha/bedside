// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside: updater,
// codec, screen-recording and sign-in items removed; new menu, icon and
// pairing window.

//! Menu bar (macOS) / system tray (Windows, Linux) UI. The server runs on
//! the tokio runtime; this owns the main thread's event loop.

use std::collections::BTreeSet;
use std::sync::Arc;
use std::time::{Duration, Instant};

use auto_launch::{AutoLaunch, AutoLaunchBuilder};
use tao::event::{Event, StartCause, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tray_icon::menu::{CheckMenuItem, Menu, MenuEvent, MenuId, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon, TrayIcon, TrayIconBuilder};

use crate::pair_window::PairWindow;
use crate::permissions;
use crate::protocol::match_code;
use crate::server::{self, Host, HostEvent};

enum UiEvent {
    Host(HostEvent),
    Menu(MenuEvent),
}

/// How often to re-check Accessibility while it's missing.
const PERMISSION_POLL: Duration = Duration::from_secs(2);

/// Start Automatically opens us with this, so the "Bedside is running"
/// message only shows when the person opens Bedside themselves.
const LOGIN_ARG: &str = "--login";

const SHOW_PAIRING: &str = "Show Pairing Code…";

/// Linux servers and SSH sessions have no desktop to put a tray in.
pub fn available() -> bool {
    if cfg!(target_os = "linux") {
        std::env::var_os("DISPLAY").is_some() || std::env::var_os("WAYLAND_DISPLAY").is_some()
    } else {
        true
    }
}

pub fn run(host: Arc<Host>, runtime: tokio::runtime::Runtime) -> anyhow::Result<()> {
    #[cfg_attr(not(target_os = "macos"), allow(unused_mut))]
    let mut event_loop = EventLoopBuilder::<UiEvent>::with_user_event().build();
    #[cfg(target_os = "macos")]
    {
        // Menu bar only: no Dock icon, no app menu.
        use tao::platform::macos::{ActivationPolicy, EventLoopExtMacOS};
        event_loop.set_activation_policy(ActivationPolicy::Accessory);
    }

    let proxy = event_loop.create_proxy();
    MenuEvent::set_event_handler(Some(move |e| {
        let _ = proxy.send_event(UiEvent::Menu(e));
    }));
    let proxy = event_loop.create_proxy();
    let events: server::Events = Arc::new(move |e: HostEvent| {
        eprintln!("{e}");
        let _ = proxy.send_event(UiEvent::Host(e));
    });
    runtime.spawn(server::run(host.clone(), events));

    let mut ui: Option<TrayUi> = None;
    let mut pair_window: Option<PairWindow> = None;
    let mut next_permission_check = Instant::now();
    event_loop.run(move |event, target, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            // macOS wants the tray created once the loop is actually running.
            Event::NewEvents(StartCause::Init) => match TrayUi::new(&host) {
                Ok(t) => {
                    ui = Some(t);
                    if !std::env::args().any(|a| a == LOGIN_ARG) {
                        show_running();
                    }
                }
                Err(e) => {
                    eprintln!("couldn't create tray icon: {e}");
                    *control_flow = ControlFlow::Exit;
                }
            },
            Event::NewEvents(StartCause::ResumeTimeReached { .. }) => {
                if let Some(ui) = ui.as_mut() {
                    ui.refresh_permissions();
                }
                next_permission_check = Instant::now() + PERMISSION_POLL;
            }
            Event::UserEvent(UiEvent::Host(e)) => {
                // The phone it was showing for is in: the code has done its job.
                if matches!(e, HostEvent::Paired(_)) {
                    pair_window = None;
                }
                if let Some(ui) = ui.as_mut() {
                    ui.on_host_event(e, &host);
                }
            }
            Event::UserEvent(UiEvent::Menu(e)) => {
                let Some(ui) = ui.as_mut() else { return };
                if e.id == ui.quit.id() {
                    if confirm(
                        "Quit Bedside?",
                        "Your phone won't be able to control this computer until you open Bedside again.",
                        "Quit",
                    ) {
                        host.shutdown();
                        *control_flow = ControlFlow::Exit;
                    }
                } else if e.id == ui.show_qr.id() {
                    match &pair_window {
                        Some(w) => w.focus(),
                        None => match PairWindow::open(target, &host) {
                            Ok(w) => pair_window = Some(w),
                            Err(e) => eprintln!("couldn't show the pairing code: {e:#}"),
                        },
                    }
                } else if e.id == ui.forget.id() {
                    if confirm(
                        "Forget paired phones?",
                        "Every phone paired with this computer loses access, including any lost phone. Each one has to pair again with the PIN.",
                        "Forget",
                    ) {
                        let n = host.forget_phones();
                        eprintln!("forgot {n} paired phone(s)");
                    }
                } else if e.id == ui.login.id() {
                    ui.toggle_login();
                } else if e.id == ui.allow_accessibility.id() {
                    permissions::request_accessibility();
                }
            }
            Event::WindowEvent { window_id, event, .. } if pair_window.as_ref().is_some_and(|w| w.id() == window_id) => {
                match event {
                    WindowEvent::CloseRequested => pair_window = None,
                    WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } | WindowEvent::ThemeChanged(_) => {
                        if let Some(w) = &pair_window {
                            w.request_redraw();
                        }
                    }
                    _ => {}
                }
            }
            Event::RedrawRequested(id) => {
                if let Some(w) = pair_window.as_mut().filter(|w| w.id() == id) {
                    w.draw();
                }
            }
            _ => {}
        }
        if ui.as_ref().is_some_and(|ui| !ui.accessibility) && *control_flow == ControlFlow::Wait {
            *control_flow = ControlFlow::WaitUntil(next_permission_check);
        }
    });
}

struct TrayUi {
    _tray: TrayIcon,
    menu: Menu,
    address: MenuItem,
    accessibility: bool,
    allow_accessibility: MenuItem,
    /// Shown above the phone lines while something is wrong.
    warning: MenuItem,
    warning_shown: bool,
    /// One line per connected phone, or "No phone connected".
    phone_lines: Vec<MenuItem>,
    browser: MenuItem,
    show_qr: MenuItem,
    forget: MenuItem,
    login: CheckMenuItem,
    quit: MenuItem,
    auto_launch: Option<AutoLaunch>,
    devices: BTreeSet<String>,
}

impl TrayUi {
    fn new(host: &Host) -> anyhow::Result<Self> {
        let auto_launch = login_item();
        let title = MenuItem::new(format!("Bedside · {}", host.name), false, None);
        let address = MenuItem::new(address_text(host), false, None);
        let pin = MenuItem::new(
            format!("PIN {} · Match code {}", host.pairing.pin, match_code(&host.identity.fingerprint)),
            false,
            None,
        );
        let show_qr = MenuItem::new(SHOW_PAIRING, true, None);
        let forget = MenuItem::new("Forget Paired Phones…", true, None);
        let warning = MenuItem::new("", false, None);
        let browser = MenuItem::new(extension_text(false), false, None);
        let enabled = auto_launch.as_ref().is_some_and(|a| a.is_enabled().unwrap_or(false));
        if enabled && let Some(auto) = &auto_launch {
            // Rewrite it so it points at this copy, in case the app moved.
            let _ = auto.enable();
        }
        let login = CheckMenuItem::new("Start Automatically", auto_launch.is_some(), enabled, None);
        let version = MenuItem::new(concat!("Version ", env!("CARGO_PKG_VERSION")), false, None);
        let allow_accessibility = MenuItem::new("⚠︎ Allow Accessibility (keyboard and trackpad)…", true, None);
        let quit = MenuItem::new("Quit Bedside", true, None);

        let menu = Menu::new();
        menu.append_items(&[
            &title,
            &address,
            &pin,
            &show_qr,
            &forget,
            &PredefinedMenuItem::separator(),
            &browser,
            &PredefinedMenuItem::separator(),
            &login,
            &version,
            &PredefinedMenuItem::separator(),
            &quit,
        ])?;

        let builder =
            TrayIconBuilder::new().with_menu(Box::new(menu.clone())).with_tooltip(format!("Bedside · {}", host.name));
        // macOS tints a template icon to match the menu bar.
        #[cfg(target_os = "macos")]
        let builder = builder.with_icon_templated(icon());
        #[cfg(not(target_os = "macos"))]
        let builder = builder.with_icon(icon());
        let tray = builder.build()?;

        let mut ui = Self {
            _tray: tray,
            menu,
            address,
            accessibility: true,
            allow_accessibility,
            warning,
            warning_shown: false,
            phone_lines: Vec::new(),
            browser,
            show_qr,
            forget,
            login,
            quit,
            auto_launch,
            devices: BTreeSet::new(),
        };
        ui.refresh_phones();
        ui.refresh_permissions();
        Ok(ui)
    }

    fn on_host_event(&mut self, e: HostEvent, host: &Host) {
        match e {
            HostEvent::Listening => {
                // The network may have changed while the port was busy.
                self.address.set_text(address_text(host));
                self.set_warning(None);
            }
            HostEvent::Paired(_) => {}
            HostEvent::Connected(d) => {
                self.devices.insert(d);
                self.refresh_phones();
            }
            HostEvent::Disconnected(d) => {
                self.devices.remove(&d);
                self.refresh_phones();
            }
            HostEvent::Extension(on) => self.browser.set_text(extension_text(on)),
            HostEvent::Failed(msg) => self.set_warning(Some(&msg)),
        }
    }

    fn position(&self, id: &MenuId) -> Option<usize> {
        self.menu.items().iter().position(|i| i.id() == id)
    }

    /// Rewrites the phone lines, which sit just above the extension line.
    fn refresh_phones(&mut self) {
        for line in self.phone_lines.drain(..) {
            let _ = self.menu.remove(&line);
        }
        self.phone_lines = if self.devices.is_empty() {
            vec![MenuItem::new("No phone connected", false, None)]
        } else {
            self.devices.iter().map(|d| MenuItem::new(format!("● {d} connected"), false, None)).collect()
        };
        let Some(at) = self.position(self.browser.id()) else { return };
        for (i, line) in self.phone_lines.iter().enumerate() {
            let _ = self.menu.insert(line, at + i);
        }
    }

    fn set_warning(&mut self, msg: Option<&str>) {
        match msg {
            Some(msg) => {
                self.warning.set_text(format!("⚠︎ {msg}"));
                if !self.warning_shown
                    && let Some(at) = self.phone_lines.first().and_then(|l| self.position(l.id()))
                {
                    let _ = self.menu.insert(&self.warning, at);
                    self.warning_shown = true;
                }
            }
            None if self.warning_shown => {
                let _ = self.menu.remove(&self.warning);
                self.warning_shown = false;
            }
            None => {}
        }
    }

    fn toggle_login(&mut self) {
        let Some(auto) = &self.auto_launch else { return };
        // The checkbox has already flipped by the time we hear about the click.
        let want = self.login.is_checked();
        let result = if want { auto.enable() } else { auto.disable() };
        if let Err(e) = result {
            eprintln!("couldn't change Start Automatically: {e}");
            self.login.set_checked(!want);
        }
    }

    /// Shows the "Allow Accessibility" item under the extension line while it's missing.
    fn refresh_permissions(&mut self) {
        let now = permissions::accessibility();
        if now == self.accessibility {
            return;
        }
        if now {
            let _ = self.menu.remove(&self.allow_accessibility);
        } else if let Some(at) = self.position(self.browser.id()) {
            let _ = self.menu.insert(&self.allow_accessibility, at + 1);
        }
        self.accessibility = now;
    }
}

/// Asks before a step the person can't undo from the phone, like quitting
/// (phones lose this computer until Bedside opens again) or forgetting the
/// paired phones. Called on the main thread, as macOS needs for its alert; the
/// dialog is modal and the event loop holds its events until it closes.
#[cfg(any(target_os = "macos", windows))]
fn confirm(title: &str, description: &str, action: &str) -> bool {
    use rfd::{MessageButtons, MessageDialog, MessageDialogResult};
    let answer = MessageDialog::new()
        .set_title(title)
        .set_description(description)
        .set_buttons(MessageButtons::OkCancelCustom(action.into(), "Cancel".into()))
        .show();
    // Windows' plain message box has no custom labels: it says OK and Cancel.
    match answer {
        MessageDialogResult::Ok => true,
        MessageDialogResult::Custom(label) => label == action,
        _ => false,
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn confirm(_title: &str, _description: &str, _action: &str) -> bool {
    true
}

/// Bedside has no window, so say where it went and what to do next.
#[cfg(any(target_os = "macos", windows))]
fn show_running() {
    let place = if cfg!(target_os = "macos") {
        "It lives in the menu bar at the top of your screen."
    } else {
        "It lives in the system tray, next to the clock. If you don't see its icon, click the ^ arrow there."
    };
    rfd::MessageDialog::new()
        .set_title("Bedside is running")
        .set_description(format!("{place} Click the icon and choose {SHOW_PAIRING} to pair your phone."))
        .show();
}

#[cfg(not(any(target_os = "macos", windows)))]
fn show_running() {}

fn address_text(host: &Host) -> String {
    format!("Address {}", host.address().unwrap_or_else(|| "not on a network".into()))
}

fn extension_text(connected: bool) -> &'static str {
    if connected { "● Browser extension connected" } else { "○ Browser extension not connected" }
}

fn login_item() -> Option<AutoLaunch> {
    let exe = std::env::current_exe().ok()?;
    AutoLaunchBuilder::new()
        .set_app_name("bedside")
        .set_app_path(&exe.to_string_lossy())
        .set_args(&[LOGIN_ARG])
        .build()
        .ok()
}

/// The logo as a template image: black + alpha, 18 pt @2x.
#[cfg(not(windows))]
const TRAY_PNG: &[u8] = include_bytes!("../assets/tray-template.png");
/// The logo in the accent colour, 16 to 256 px.
#[cfg(windows)]
const TRAY_ICO: &[u8] = include_bytes!("../assets/tray.ico");

/// macOS gets the template (it tints it for the menu bar), Linux the same
/// shape in the accent colour, Windows the colour ICO at the tray's size.
#[cfg(not(windows))]
fn icon() -> Icon {
    let Some((mut rgba, w, h)) = decode_png(TRAY_PNG) else { return drawn_icon() };
    if !cfg!(target_os = "macos") {
        for px in rgba.as_chunks_mut::<4>().0 {
            px[..3].copy_from_slice(&[0x7c, 0x5c, 0xff]);
        }
    }
    Icon::from_rgba(rgba, w, h).unwrap_or_else(|_| drawn_icon())
}

#[cfg(windows)]
fn icon() -> Icon {
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSMICON};
    // Windows loads icons from files, so the embedded one is written out first.
    let path = std::env::temp_dir().join("bedside-tray.ico");
    let size = unsafe { GetSystemMetrics(SM_CXSMICON) }.max(16) as u32;
    std::fs::write(&path, TRAY_ICO)
        .ok()
        .and_then(|_| Icon::from_path(&path, Some((size, size))).ok())
        .unwrap_or_else(drawn_icon)
}

/// RGBA pixels, width and height of an 8-bit RGBA or grey + alpha PNG.
#[cfg(not(windows))]
fn decode_png(bytes: &[u8]) -> Option<(Vec<u8>, u32, u32)> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut reader = decoder.read_info().ok()?;
    let mut buf = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut buf).ok()?;
    buf.truncate(info.buffer_size());
    let rgba = match info.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::GrayscaleAlpha => buf.as_chunks::<2>().0.iter().flat_map(|&[g, a]| [g, g, g, a]).collect(),
        _ => return None,
    };
    Some((rgba, info.width, info.height))
}

/// Fallback if the logo can't be loaded: a bed drawn in code. Black on
/// transparent for macOS's template, indigo elsewhere.
fn drawn_icon() -> Icon {
    const S: usize = 44;
    const LINES: [((f32, f32), (f32, f32)); 6] = [
        ((6.0, 10.0), (6.0, 36.0)),   // headboard
        ((6.0, 26.0), (39.0, 26.0)),  // mattress top
        ((6.0, 32.0), (39.0, 32.0)),  // frame
        ((39.0, 26.0), (39.0, 36.0)), // foot
        ((11.0, 21.0), (19.0, 21.0)), // pillow
        ((22.0, 22.0), (36.0, 22.0)), // blanket
    ];
    let mut rgba = vec![0u8; S * S * 4];
    for y in 0..S {
        for x in 0..S {
            let p = (x as f32 + 0.5, y as f32 + 0.5);
            let d = LINES.iter().map(|&(a, b)| distance_to_segment(p, a, b)).fold(f32::MAX, f32::min);
            let alpha = (2.0 - d).clamp(0.0, 1.0);
            let out = &mut rgba[(y * S + x) * 4..][..4];
            if !cfg!(target_os = "macos") {
                out[..3].copy_from_slice(&[0x5b, 0x5b, 0xd6]);
            }
            out[3] = (alpha * 255.0) as u8;
        }
    }
    Icon::from_rgba(rgba, S as u32, S as u32).expect("valid icon")
}

fn distance_to_segment((px, py): (f32, f32), (ax, ay): (f32, f32), (bx, by): (f32, f32)) -> f32 {
    let (dx, dy) = (bx - ax, by - ay);
    let t = (((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)).clamp(0.0, 1.0);
    (px - ax - t * dx).hypot(py - ay - t * dy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_logo_decodes() {
        #[cfg(not(windows))]
        {
            let (rgba, w, h) = decode_png(TRAY_PNG).unwrap();
            assert_eq!((w, h), (36, 36));
            assert_eq!(rgba.len(), 36 * 36 * 4);
            assert!(rgba.as_chunks::<4>().0.iter().any(|p| p[3] > 0));
        }
    }
}
