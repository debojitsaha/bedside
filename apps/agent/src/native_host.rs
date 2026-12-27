//! `bedside-agent --native-host`: the process Chrome (or Edge) starts for
//! the extension. It relays Native Messaging frames (4-byte native-endian
//! length + JSON) to the running agent's loopback bridge as JSON lines, and
//! back. It holds no state; if the agent isn't running it exits, and the
//! extension retries.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;

pub fn run() -> anyhow::Result<()> {
    let secret = crate::bridge::secret()?;
    let stream = TcpStream::connect(("127.0.0.1", crate::bridge::port()))?;
    // `writeln!` writes a line in pieces; without this the newline can wait for an ACK.
    stream.set_nodelay(true)?;
    let mut to_agent = stream.try_clone()?;
    writeln!(to_agent, "{}", serde_json::json!({ "t": "hello", "secret": secret }))?;

    // Chrome -> agent.
    std::thread::spawn(move || {
        let mut stdin = std::io::stdin().lock();
        loop {
            let mut len = [0u8; 4];
            if stdin.read_exact(&mut len).is_err() {
                break; // the extension disconnected
            }
            let len = u32::from_ne_bytes(len) as usize;
            if len > 4 * 1024 * 1024 {
                break;
            }
            let mut buf = vec![0u8; len];
            if stdin.read_exact(&mut buf).is_err() {
                break;
            }
            // Re-serialize so the line can't contain raw newlines.
            let Ok(v) = serde_json::from_slice::<serde_json::Value>(&buf) else { continue };
            if writeln!(to_agent, "{v}").is_err() {
                break;
            }
        }
        let _ = to_agent.shutdown(std::net::Shutdown::Both);
        std::process::exit(0);
    });

    // Agent -> Chrome.
    let mut stdout = std::io::stdout().lock();
    for line in BufReader::new(stream).lines() {
        let line = line?;
        let bytes = line.as_bytes();
        stdout.write_all(&(bytes.len() as u32).to_ne_bytes())?;
        stdout.write_all(bytes)?;
        stdout.flush()?;
    }
    Ok(())
}
