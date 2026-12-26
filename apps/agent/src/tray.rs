// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside: updater,
// codec, screen-recording and sign-in items removed; new icon.

//! Menu bar (macOS) / system tray (Windows, Linux) UI. The server runs on
//! the tokio runtime; this owns the main thread's event loop.

use std::collections::BTreeSet;
use std::sync::Arc;
use std::time::{Duration, Instant};

use auto_launch::{AutoLaunch, AutoLaunchBuilder};
use tao::event::{Event, StartCause};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tray_icon::menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon, TrayIcon, TrayIconBuilder};

use crate::permissions;
use crate::server::{self, Host, HostEvent};

enum UiEvent {
    Host(HostEvent),
    Menu(MenuEvent),
}

/// How often to re-check Accessibility while it's missing.
const PERMISSION_POLL: Duration = Duration::from_secs(2);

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
    let mut next_permission_check = Instant::now();
    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            // macOS wants the tray created once the loop is actually running.
            Event::NewEvents(StartCause::Init) => match TrayUi::new(&host) {
                Ok(t) => ui = Some(t),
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
                if let Some(ui) = ui.as_mut() {
                    ui.on_host_event(e);
                }
            }
            Event::UserEvent(UiEvent::Menu(e)) => {
                let Some(ui) = ui.as_mut() else { return };
                if e.id == ui.quit.id() {
                    host.shutdown();
                    *control_flow = ControlFlow::Exit;
                } else if e.id == ui.show_qr.id() {
                    show_pairing_page(&host);
                } else if e.id == ui.login.id() {
                    ui.toggle_login();
                } else if e.id == ui.allow_accessibility.id() {
                    permissions::request_accessibility();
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
    accessibility: bool,
    allow_accessibility: MenuItem,
    status: MenuItem,
    browser: MenuItem,
    show_qr: MenuItem,
    login: CheckMenuItem,
    quit: MenuItem,
    auto_launch: Option<AutoLaunch>,
    devices: BTreeSet<String>,
}

impl TrayUi {
    fn new(host: &Host) -> anyhow::Result<Self> {
        let auto_launch = login_item();
        let title = MenuItem::new(format!("bedside · {}", host.name), false, None);
        let pin = MenuItem::new(format!("Pairing PIN: {}", host.pairing.pin), false, None);
        let show_qr = MenuItem::new("Show Pairing QR Code…", true, None);
        let status = MenuItem::new("Starting…", false, None);
        let browser = MenuItem::new("Browser extension: not connected", false, None);
        let enabled = auto_launch.as_ref().is_some_and(|a| a.is_enabled().unwrap_or(false));
        if enabled && let Some(auto) = &auto_launch {
            // Rewrite it so it points at this copy, in case the app moved.
            let _ = auto.enable();
        }
        let login = CheckMenuItem::new("Start Automatically", auto_launch.is_some(), enabled, None);
        let version = MenuItem::new(concat!("Version ", env!("CARGO_PKG_VERSION")), false, None);
        let allow_accessibility = MenuItem::new("⚠︎ Allow Accessibility (keyboard and trackpad)…", true, None);
        let quit = MenuItem::new("Quit bedside", true, None);

        let menu = Menu::new();
        menu.append_items(&[
            &title,
            &pin,
            &show_qr,
            &PredefinedMenuItem::separator(),
            &status,
            &browser,
            &PredefinedMenuItem::separator(),
            &login,
            &version,
            &PredefinedMenuItem::separator(),
            &quit,
        ])?;

        let builder =
            TrayIconBuilder::new().with_menu(Box::new(menu.clone())).with_tooltip(format!("bedside · {}", host.name));
        // macOS tints a template icon to match the menu bar.
        #[cfg(target_os = "macos")]
        let builder = builder.with_icon_templated(icon());
        #[cfg(not(target_os = "macos"))]
        let builder = builder.with_icon(icon());
        let tray = builder.build()?;

        let mut ui = Self {
            _tray: tray,
            menu,
            accessibility: true,
            allow_accessibility,
            status,
            browser,
            show_qr,
            login,
            quit,
            auto_launch,
            devices: BTreeSet::new(),
        };
        ui.refresh_permissions();
        Ok(ui)
    }

    fn on_host_event(&mut self, e: HostEvent) {
        match e {
            HostEvent::Listening => {}
            HostEvent::Connected(d) => {
                self.devices.insert(d);
            }
            HostEvent::Disconnected(d) => {
                self.devices.remove(&d);
            }
            HostEvent::Extension(on) => {
                self.browser.set_text(if on {
                    "Browser extension: connected"
                } else {
                    "Browser extension: not connected"
                });
                return;
            }
            HostEvent::Failed(msg) => {
                self.status.set_text(format!("⚠︎ {msg}"));
                return;
            }
        }
        self.status.set_text(if self.devices.is_empty() {
            "No phones connected".to_string()
        } else {
            format!("Connected: {}", self.devices.iter().cloned().collect::<Vec<_>>().join(", "))
        });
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

    /// Shows the "Allow Accessibility" item under the title while it's missing.
    fn refresh_permissions(&mut self) {
        let now = permissions::accessibility();
        if now == self.accessibility {
            return;
        }
        if now {
            let _ = self.menu.remove(&self.allow_accessibility);
        } else {
            let _ = self.menu.insert(&self.allow_accessibility, 1);
        }
        self.accessibility = now;
    }
}

fn login_item() -> Option<AutoLaunch> {
    let exe = std::env::current_exe().ok()?;
    AutoLaunchBuilder::new().set_app_name("bedside").set_app_path(&exe.to_string_lossy()).build().ok()
}

/// Write a page with a big QR code and open it in the default browser.
fn show_pairing_page(host: &Host) {
    let Some(url) = host.pairing_url() else {
        eprintln!("no network address to pair with");
        return;
    };
    let Ok(code) = qrcode::QrCode::new(url.as_bytes()) else { return };
    let svg = code.render::<qrcode::render::svg::Color>().min_dimensions(320, 320).quiet_zone(true).build();
    let name = html_escape(&host.name);
    let page = format!(
        r#"<!doctype html><meta charset="utf-8"><title>Pair with bedside</title>
<style>
  body {{ font: 16px -apple-system, system-ui, sans-serif; background: #0b0b0f; color: #eee;
         display: grid; place-items: center; min-height: 100vh; margin: 0; }}
  main {{ text-align: center; }}
  .qr {{ background: #fff; padding: 20px; border-radius: 20px; display: inline-block; }}
  .qr svg {{ display: block; width: 320px; height: 320px; }}
  .pin {{ font: 600 34px ui-monospace, monospace; letter-spacing: .15em; margin: 8px 0 0; }}
  p {{ color: #aaa; }}
</style>
<main>
  <h1>Pair with {name}</h1>
  <div class="qr">{svg}</div>
  <p>Scan with the bedside app, or enter this PIN:</p>
  <div class="pin">{pin}</div>
</main>"#,
        pin = host.pairing.pin,
    );
    let path = std::env::temp_dir().join("bedside-pair.html");
    if let Err(e) = std::fs::write(&path, page) {
        eprintln!("couldn't write pairing page: {e}");
        return;
    }
    if let Err(e) = open::that(&path) {
        eprintln!("couldn't open pairing page: {e}");
    }
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// A bed drawn in code: headboard, mattress, pillow. Black-on-transparent so
/// macOS can tint it as a template image; other platforms get indigo.
fn icon() -> Icon {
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
