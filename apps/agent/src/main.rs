// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside.

// Release builds on Windows are tray apps with no console window; terminal
// mode reattaches to the console it was started from.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod bridge;
mod front;
mod identity;
mod input;
#[cfg(target_os = "macos")]
mod mac_mouse;
mod macs;
mod media;
mod native_host;
mod native_registration;
mod open;
mod pair_window;
mod pairing;
mod permissions;
mod protocol;
mod server;
mod sleep;
mod tray;
mod volume;

use std::sync::Arc;

use server::{Events, Host};

fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--version") {
        attach_console();
        println!("bedside-agent {}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    // Chrome starts us like this for the extension (its origin is the next argument);
    // Firefox passes our manifest's path and the add-on id.
    if args
        .iter()
        .any(|a| a == "--native-host" || a.starts_with("chrome-extension://") || a == native_registration::FIREFOX_ID)
    {
        return native_host::run();
    }
    if let Err(e) = native_registration::ensure() {
        eprintln!("couldn't register the browser bridge: {e:#}");
    }
    let host = Arc::new(Host::new()?);
    let runtime = tokio::runtime::Runtime::new()?;
    if args.iter().any(|a| a == "--headless") || !tray::available() {
        return run_headless(host, runtime);
    }
    tray::run(host, runtime)
}

/// Terminal mode: print the PIN and QR code, log events and what's playing,
/// Ctrl+C to quit.
fn run_headless(host: Arc<Host>, runtime: tokio::runtime::Runtime) -> anyhow::Result<()> {
    attach_console();
    println!("Bedside agent {} \"{}\" on port {}", env!("CARGO_PKG_VERSION"), host.name, host.port);
    print_pairing(&host);
    let events: Events = Arc::new(|e| println!("{e}"));
    let mut state = host.media.subscribe();
    runtime.block_on(async {
        let log_state = async {
            while state.changed().await.is_ok() {
                for s in state.borrow_and_update().iter() {
                    println!(
                        "  {} {} · {} · {}/{} s · {:?}",
                        if s.playing { "▶" } else { "⏸" },
                        s.app,
                        s.title,
                        s.position_now() / 1000,
                        s.dur_ms / 1000,
                        s.caps
                    );
                }
            }
        };
        tokio::select! {
            _ = server::run(host.clone(), events) => {}
            _ = log_state => {}
            _ = tokio::signal::ctrl_c() => {}
            _ = terminated() => {}
        }
    });
    host.shutdown();
    Ok(())
}

/// Release builds on Windows have no console of their own; print to the one
/// we were started from.
fn attach_console() {
    #[cfg(windows)]
    unsafe {
        windows_sys::Win32::System::Console::AttachConsole(windows_sys::Win32::System::Console::ATTACH_PARENT_PROCESS);
    }
}

/// `kill` and service managers send SIGTERM; treat it like ctrl-c so we
/// still say goodbye on the network instead of lingering in phones' lists.
#[cfg(unix)]
async fn terminated() {
    use tokio::signal::unix::{SignalKind, signal};
    match signal(SignalKind::terminate()) {
        Ok(mut s) => {
            s.recv().await;
        }
        Err(_) => std::future::pending().await,
    }
}

#[cfg(not(unix))]
async fn terminated() {
    std::future::pending().await
}

/// Print the PIN and a QR code the Bedside app can scan to pair instantly.
fn print_pairing(host: &Host) {
    println!("Pairing PIN: {}", host.pairing.pin);
    println!("Match code: {}", protocol::match_code(&host.identity.fingerprint));
    if let Some(address) = host.address() {
        println!("Address: {address}");
    }
    let Some(url) = host.pairing_url() else { return };
    if let Ok(code) = qrcode::QrCode::new(url.as_bytes()) {
        let qr = code
            .render::<qrcode::render::unicode::Dense1x2>()
            .dark_color(qrcode::render::unicode::Dense1x2::Light)
            .light_color(qrcode::render::unicode::Dense1x2::Dark)
            .quiet_zone(true)
            .build();
        println!("\nScan with the Bedside app to pair:\n{qr}");
    }
}
