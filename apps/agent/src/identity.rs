// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside.

//! The host's TLS identity: a self-signed certificate made on first run and
//! kept in the config dir. Phones pin its SHA-256 fingerprint, which they
//! learn from the pairing QR code or the Bonjour TXT record.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use sha2::{Digest, Sha256};
use tokio_rustls::TlsAcceptor;
use tokio_rustls::rustls::ServerConfig;
use tokio_rustls::rustls::crypto::ring;
use tokio_rustls::rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};

pub struct Identity {
    pub acceptor: TlsAcceptor,
    /// Lowercase hex SHA-256 of the certificate (DER).
    pub fingerprint: String,
}

impl Identity {
    pub fn load_or_create() -> anyhow::Result<Self> {
        let dir = config_dir();
        let (cert_path, key_path) = (dir.join("identity.der"), dir.join("identity-key.der"));
        let (cert, key) = match (std::fs::read(&cert_path), std::fs::read(&key_path)) {
            (Ok(cert), Ok(key)) => (cert, key),
            _ => {
                let made = rcgen::generate_simple_self_signed(vec!["bedside-agent".to_string()])?;
                let (cert, key) = (made.cert.der().to_vec(), made.signing_key.serialize_der());
                std::fs::create_dir_all(&dir)?;
                std::fs::write(&cert_path, &cert)?;
                write_private(&key_path, &key)?;
                (cert, key)
            }
        };

        let fingerprint = Sha256::digest(&cert).iter().map(|b| format!("{b:02x}")).collect();
        // ring keeps the build free of cmake/nasm on Windows; it lacks only
        // post-quantum key exchange, which LAN pinning doesn't need yet.
        #[allow(deprecated)]
        let config = ServerConfig::builder_with_provider(Arc::new(ring::default_provider()))
            .with_safe_default_protocol_versions()?
            .with_no_client_auth()
            .with_single_cert(
                vec![CertificateDer::from(cert)],
                PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(key)),
            )?;
        Ok(Self { acceptor: TlsAcceptor::from(Arc::new(config)), fingerprint })
    }
}

pub fn config_dir() -> PathBuf {
    dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("bedside")
}

/// Write a file only this user can read. The old file is removed first and
/// the new one created fresh with mode 0600 on Unix, so a symlink left at the
/// path is never followed and the file is never readable by others, even
/// for a moment.
pub fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path)?.write_all(bytes)
}
