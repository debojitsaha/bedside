// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside.

//! Pairing: a 6-digit PIN shown on the host is traded once for a long-lived
//! token that the phone stores and presents on every later connection.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use rand::RngExt;

pub struct Pairing {
    pub pin: String,
    path: PathBuf,
    /// token -> device name
    devices: Mutex<HashMap<String, String>>,
    /// False where no one can see the PIN: only already-paired phones get in.
    accepts_pin: bool,
    /// Wrong PINs since the last lockout, and when the current lockout ends.
    /// Global rather than per address, so switching addresses doesn't help a guesser.
    guesses: Mutex<(u32, Option<Instant>)>,
}

/// Wrong PINs allowed before pairing pauses for `LOCKOUT`. Five a minute
/// makes guessing all million PINs take months, even on a café network.
const MAX_GUESSES: u32 = 5;
const LOCKOUT: Duration = Duration::from_secs(60);

impl Pairing {
    pub fn load() -> Self {
        let path = crate::identity::config_dir().join("devices.json");
        let devices = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let pin = format!("{:06}", rand::rng().random_range(0..1_000_000));
        Self { pin, path, devices: Mutex::new(devices), accepts_pin: true, guesses: Mutex::new((0, None)) }
    }

    /// Returns the token to hand back to the client, or why it was rejected.
    pub fn authorize(&self, name: &str, pin: Option<&str>, token: Option<&str>) -> Result<String, &'static str> {
        let mut devices = self.devices.lock().unwrap();
        if let Some(t) = token
            && devices.contains_key(t)
        {
            return Ok(t.to_string());
        }
        if !self.accepts_pin {
            return Err("Pairing is turned off on this computer.");
        }
        let Some(pin) = pin else { return Err("pairing failed: wrong PIN") };
        let mut guesses = self.guesses.lock().unwrap();
        if guesses.1.is_some_and(|until| Instant::now() < until) {
            return Err("Too many wrong PINs. Wait a minute, then try again.");
        }
        if pin != self.pin {
            guesses.0 += 1;
            if guesses.0 >= MAX_GUESSES {
                *guesses = (0, Some(Instant::now() + LOCKOUT));
                return Err("Too many wrong PINs. Wait a minute, then try again.");
            }
            return Err("pairing failed: wrong PIN");
        }
        *guesses = (0, None);
        let mut bytes = [0u8; 24];
        rand::rng().fill(&mut bytes);
        let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        devices.insert(token.clone(), name.to_string());
        self.save(&devices);
        Ok(token)
    }

    /// Revokes every paired phone: their tokens stop working, and each one
    /// has to pair again with the PIN. Returns how many there were.
    pub fn forget_all(&self) -> usize {
        let mut devices = self.devices.lock().unwrap();
        let n = devices.len();
        devices.clear();
        self.save(&devices);
        n
    }

    fn save(&self, devices: &HashMap<String, String>) {
        if let Some(dir) = self.path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(s) = serde_json::to_string_pretty(devices)
            && let Err(e) = crate::identity::write_private(&self.path, s.as_bytes())
        {
            eprintln!("could not save paired devices: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wrong_pins_lock_out_even_the_right_one() {
        let p = Pairing {
            pin: "123456".into(),
            path: std::env::temp_dir().join("bedside-test-devices.json"),
            devices: Mutex::new(HashMap::new()),
            accepts_pin: true,
            guesses: Mutex::new((0, None)),
        };
        for _ in 0..MAX_GUESSES {
            assert!(p.authorize("phone", Some("000000"), None).is_err());
        }
        assert!(p.authorize("phone", Some("123456"), None).unwrap_err().starts_with("Too many"));
        // A device that already paired still gets in by token.
        p.devices.lock().unwrap().insert("tok".into(), "old phone".into());
        assert_eq!(p.authorize("old phone", None, Some("tok")).unwrap(), "tok");
    }

    #[test]
    fn forgotten_tokens_stop_working() {
        let p = Pairing {
            pin: "123456".into(),
            path: std::env::temp_dir().join(format!("bedside-test-forget-{}.json", std::process::id())),
            devices: Mutex::new(HashMap::new()),
            accepts_pin: true,
            guesses: Mutex::new((0, None)),
        };
        let token = p.authorize("phone", Some("123456"), None).unwrap();
        assert_eq!(p.forget_all(), 1);
        assert!(p.authorize("phone", None, Some(&token)).is_err());
        let _ = std::fs::remove_file(&p.path);
    }
}
