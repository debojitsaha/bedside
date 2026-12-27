//! "Show Pairing Code…": a small window of the app's own with the QR code,
//! address, PIN and match code, drawn by hand into a pixel buffer. Nothing is
//! written to disk and no browser is involved, so the PIN only ever shows on
//! this screen.

use std::num::NonZeroU32;
use std::rc::Rc;

use fontdue::{Font, FontSettings};
use qrcode::{Color, QrCode};
use softbuffer::{Context, Surface};
use tao::dpi::LogicalSize;
use tao::event_loop::EventLoopWindowTarget;
use tao::window::{Theme, Window, WindowBuilder, WindowId};

use crate::protocol::match_code;
use crate::server::Host;

/// Plus Jakarta Sans, the app's typeface (SIL Open Font License 1.1, see
/// assets/fonts/OFL.txt).
const MEDIUM: &[u8] = include_bytes!("../assets/fonts/PlusJakartaSans-Medium.ttf");
const EXTRA_BOLD: &[u8] = include_bytes!("../assets/fonts/PlusJakartaSans-ExtraBold.ttf");

/// The window's width in logical pixels; its height follows from the text.
const WIDTH: f32 = 360.0;
const PAD: f32 = 24.0;
const QR: f32 = 240.0;
const QR_PAD: f32 = 18.0;
const FACT_HEIGHT: f32 = 68.0;
const GAP: f32 = 12.0;

struct Colors {
    bg: u32,
    card: u32,
    fg: u32,
    muted: u32,
}

/// Midnight Grape, the app's default theme, with muted mixed 60/40 from text and bg as on the phone.
const DARK: Colors = Colors { bg: 0x0F0B1E, card: 0x2A1F4A, fg: 0xF2EEFF, muted: 0x9793A5 };
const LIGHT: Colors = Colors { bg: 0xF2EEFF, card: 0xFFFFFF, fg: 0x0F0B1E, muted: 0x6A6678 };
const WHITE: u32 = 0xFFFFFF;
const BLACK: u32 = 0x000000;

pub struct PairWindow {
    window: Rc<Window>,
    surface: Surface<Rc<Window>, Rc<Window>>,
    page: Page,
}

impl PairWindow {
    pub fn open<T>(target: &EventLoopWindowTarget<T>, host: &Host) -> anyhow::Result<Self> {
        let (Some(url), Some(address)) = (host.pairing_url(), host.address()) else {
            anyhow::bail!("no network address to pair with");
        };
        let pin = host.pairing.pin.clone();
        let page = Page::new(&host.name, &url, address, pin, match_code(&host.identity.fingerprint))?;
        let height = page.paint(&mut Canvas::measure(), &LIGHT);
        let window = Rc::new(
            WindowBuilder::new()
                .with_title("Pair with Bedside")
                .with_inner_size(LogicalSize::new(WIDTH, height))
                .with_resizable(false)
                .with_minimizable(false)
                .with_maximizable(false)
                .build(target)?,
        );
        let context = Context::new(window.clone()).map_err(|e| anyhow::anyhow!("{e}"))?;
        let surface = Surface::new(&context, window.clone()).map_err(|e| anyhow::anyhow!("{e}"))?;
        window.set_focus();
        window.request_redraw();
        Ok(Self { window, surface, page })
    }

    pub fn id(&self) -> WindowId {
        self.window.id()
    }

    pub fn focus(&self) {
        self.window.set_focus();
    }

    pub fn request_redraw(&self) {
        self.window.request_redraw();
    }

    pub fn draw(&mut self) {
        let size = self.window.inner_size();
        let (Some(w), Some(h)) = (NonZeroU32::new(size.width), NonZeroU32::new(size.height)) else { return };
        if let Err(e) = self.surface.resize(w, h) {
            eprintln!("couldn't draw the pairing window: {e}");
            return;
        }
        let Ok(mut buffer) = self.surface.buffer_mut() else { return };
        let mut canvas = Canvas {
            px: &mut buffer,
            width: size.width as usize,
            height: size.height as usize,
            scale: self.window.scale_factor() as f32,
        };
        let colors = if self.window.theme() == Theme::Dark { &DARK } else { &LIGHT };
        self.page.paint(&mut canvas, colors);
        if let Err(e) = buffer.present() {
            eprintln!("couldn't draw the pairing window: {e}");
        }
    }
}

/// What the window shows, laid out like the phone app's cards.
struct Page {
    medium: Font,
    bold: Font,
    qr: QrCode,
    lead: String,
    address: String,
    pin: String,
    matching: String,
}

impl Page {
    fn new(name: &str, url: &str, address: String, pin: String, matching: String) -> anyhow::Result<Self> {
        let font = |bytes| Font::from_bytes(bytes, FontSettings::default()).map_err(anyhow::Error::msg);
        Ok(Self {
            medium: font(MEDIUM)?,
            bold: font(EXTRA_BOLD)?,
            qr: QrCode::new(url.as_bytes())?,
            lead: format!("Scan this with the Bedside app on your phone to control {name}."),
            address,
            pin,
            matching,
        })
    }

    /// Draws the page and returns its height, in logical pixels.
    fn paint(&self, c: &mut Canvas, k: &Colors) -> f32 {
        let inner = WIDTH - 2.0 * PAD;
        c.fill(k.bg);
        let mut y = c.paragraph(&self.bold, 26.0, 34.0, PAD, inner, "Pair with Bedside", k.fg);
        y = c.paragraph(&self.medium, 14.0, 20.0, y + 4.0, inner, &self.lead, k.muted) + 16.0;

        let hint = "No camera? Tap “Type it instead” and enter these.";
        let hint_lines = wrap(&self.medium, 13.0, hint, inner - 2.0 * GAP).len() as f32;
        let qr_box = QR + 2.0 * QR_PAD;
        c.rounded_rect(PAD, y, inner, QR_PAD + qr_box + 12.0 + hint_lines * 18.0 + 16.0, 28.0, k.card);
        c.rounded_rect((WIDTH - qr_box) / 2.0, y + QR_PAD, qr_box, qr_box, 22.0, WHITE);
        c.qr(&self.qr, (WIDTH - QR) / 2.0, y + 2.0 * QR_PAD);
        y = c.paragraph(&self.medium, 13.0, 18.0, y + QR_PAD + qr_box + 12.0, inner - 2.0 * GAP, hint, k.muted);
        y += 16.0 + GAP;

        let left = (inner - GAP) * 1.3 / 2.3;
        self.fact(c, k, PAD, y, left, "ADDRESS", &self.address, 16.0);
        self.fact(c, k, PAD + left + GAP, y, inner - GAP - left, "PIN", &self.pin, 18.0);
        y += FACT_HEIGHT + GAP;
        self.fact(c, k, PAD, y, inner, "MATCH CODE", &self.matching, 18.0);
        y += FACT_HEIGHT + 16.0;

        let note = "Your phone shows the same match code when it's talking to this computer.";
        c.paragraph(&self.medium, 12.0, 17.0, y, inner, note, k.muted) + PAD
    }

    /// A small card with an uppercase label over a value, the value shrunk if it wouldn't fit.
    #[allow(clippy::too_many_arguments)]
    fn fact(&self, c: &mut Canvas, k: &Colors, x: f32, y: f32, w: f32, label: &str, value: &str, size: f32) {
        c.rounded_rect(x, y, w, FACT_HEIGHT, 20.0, k.card);
        c.line(&self.bold, 11.0, x + 14.0, y + 12.0, 16.0, label, k.muted);
        let room = w - 28.0;
        let size = size.min(size * room / measure(&self.bold, size, value).max(1.0));
        c.line(&self.bold, size, x + 14.0, y + 32.0, 24.0, value, k.fg);
    }
}

/// The window's pixels (0RGB, as softbuffer wants them), drawn in logical
/// coordinates scaled to physical ones.
struct Canvas<'a> {
    px: &'a mut [u32],
    width: usize,
    height: usize,
    scale: f32,
}

impl Canvas<'_> {
    /// No pixels: painting into it only measures the page.
    fn measure() -> Canvas<'static> {
        Canvas { px: &mut [], width: 0, height: 0, scale: 1.0 }
    }

    fn fill(&mut self, color: u32) {
        self.px.fill(color);
    }

    fn blend(&mut self, x: i64, y: i64, color: u32, alpha: f32) {
        if x < 0 || y < 0 || x as usize >= self.width || y as usize >= self.height || alpha <= 0.0 {
            return;
        }
        let dst = &mut self.px[y as usize * self.width + x as usize];
        let mix = |shift: u32| {
            let (s, d) = ((color >> shift) & 0xFF, (*dst >> shift) & 0xFF);
            ((s as f32 * alpha + d as f32 * (1.0 - alpha)).round() as u32) << shift
        };
        *dst = mix(16) | mix(8) | mix(0);
    }

    /// A filled rectangle with anti-aliased round corners.
    fn rounded_rect(&mut self, x: f32, y: f32, w: f32, h: f32, r: f32, color: u32) {
        let s = self.scale;
        let (half_w, half_h, r) = (w * s / 2.0, h * s / 2.0, r * s);
        let (cx, cy) = (x * s + half_w, y * s + half_h);
        for py in (y * s).floor() as i64..(((y + h) * s).ceil() as i64).min(self.height as i64) {
            for px in (x * s).floor() as i64..(((x + w) * s).ceil() as i64).min(self.width as i64) {
                let qx = ((px as f32 + 0.5 - cx).abs() - (half_w - r)).max(0.0);
                let qy = ((py as f32 + 0.5 - cy).abs() - (half_h - r)).max(0.0);
                let outside = qx.hypot(qy) - r;
                self.blend(px, py, color, (0.5 - outside).clamp(0.0, 1.0));
            }
        }
    }

    /// The QR code in black on the white box, in whole pixels per module so it stays sharp.
    fn qr(&mut self, code: &QrCode, x: f32, y: f32) {
        let n = code.width();
        let size = (QR * self.scale).round() as usize;
        let module = (size / n).max(1);
        let (x0, y0) = (
            (x * self.scale).round() as usize + (size - module * n) / 2,
            (y * self.scale).round() as usize + (size - module * n) / 2,
        );
        for (i, _) in code.to_colors().iter().enumerate().filter(|(_, c)| **c == Color::Dark) {
            let (mx, my) = (x0 + i % n * module, y0 + i / n * module);
            for py in my..my + module {
                for px in mx..mx + module {
                    self.blend(px as i64, py as i64, BLACK, 1.0);
                }
            }
        }
    }

    /// One line of text, its baseline centred in a box `line_height` tall.
    #[allow(clippy::too_many_arguments)]
    fn line(&mut self, font: &Font, size: f32, x: f32, top: f32, line_height: f32, text: &str, color: u32) {
        let Some(m) = font.horizontal_line_metrics(size) else { return };
        let baseline = ((top + (line_height - m.ascent + m.descent) / 2.0 + m.ascent) * self.scale).round() as i64;
        let px_size = size * self.scale;
        let mut pen = x * self.scale;
        let mut prev = None;
        for ch in text.chars() {
            pen += prev.and_then(|p| font.horizontal_kern(p, ch, px_size)).unwrap_or(0.0);
            let (g, coverage) = font.rasterize(ch, px_size);
            let left = pen.round() as i64 + g.xmin as i64;
            let top = baseline - g.ymin as i64 - g.height as i64;
            for (i, &a) in coverage.iter().enumerate() {
                self.blend(left + (i % g.width) as i64, top + (i / g.width) as i64, color, a as f32 / 255.0);
            }
            pen += g.advance_width;
            prev = Some(ch);
        }
    }

    /// Centred lines wrapped to `width`; returns the y below them.
    #[allow(clippy::too_many_arguments)]
    fn paragraph(
        &mut self,
        font: &Font,
        size: f32,
        line_height: f32,
        y: f32,
        width: f32,
        text: &str,
        color: u32,
    ) -> f32 {
        let mut y = y;
        for line in wrap(font, size, text, width) {
            self.line(font, size, (WIDTH - measure(font, size, &line)) / 2.0, y, line_height, &line, color);
            y += line_height;
        }
        y
    }
}

/// Width of `text` in logical pixels.
fn measure(font: &Font, size: f32, text: &str) -> f32 {
    let mut prev = None;
    text.chars()
        .map(|ch| {
            let kern = prev.and_then(|p| font.horizontal_kern(p, ch, size)).unwrap_or(0.0);
            prev = Some(ch);
            kern + font.metrics(ch, size).advance_width
        })
        .sum()
}

/// Splits `text` into lines no wider than `width`, at spaces.
fn wrap(font: &Font, size: f32, text: &str, width: f32) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    for word in text.split(' ') {
        match lines.last_mut() {
            Some(line) if measure(font, size, &format!("{line} {word}")) <= width => {
                line.push(' ');
                line.push_str(word);
            }
            _ => lines.push(word.to_string()),
        }
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(name: &str) -> Page {
        let url = "bedside://pair?addr=192.168.1.5:47900&name=Mac&pin=123456&fp=7f3a91c2deadbeef";
        Page::new(name, url, "192.168.1.5".into(), "123456".into(), "7F3A-91C2-DEAD-BEEF".into()).unwrap()
    }

    #[test]
    fn long_names_wrap_and_grow_the_window() {
        let short = page("Mac").paint(&mut Canvas::measure(), &DARK);
        let long = page("Debojit’s MacBook Air in the living room upstairs").paint(&mut Canvas::measure(), &DARK);
        assert!(short > 500.0 && long > short);
        let p = page("Mac");
        assert!(wrap(&p.medium, 14.0, &p.lead, WIDTH - 2.0 * PAD).iter().all(|l| measure(&p.medium, 14.0, l) <= 312.0));
    }

    #[test]
    fn draws_the_qr_code_on_white() {
        let p = page("Mac");
        let (w, h) = (WIDTH as usize * 2, p.paint(&mut Canvas::measure(), &DARK).ceil() as usize * 2);
        let mut px = vec![0; w * h];
        p.paint(&mut Canvas { px: &mut px, width: w, height: h, scale: 2.0 }, &DARK);
        assert_eq!(px[0], DARK.bg);
        let qr = &px[(h / 3) * w + w / 4..(h / 3) * w + w * 3 / 4];
        assert!(qr.contains(&BLACK) && qr.contains(&WHITE));
    }
}
