//! Saved remote Termexo hosts and their tokens.
//!
//! The list itself lives in `app_settings` (`remote_hosts`); each host's access token lives in the
//! platform keyring under `remote-host-token:<id>` and is never serialized back to the frontend.

use serde::{Deserialize, Serialize};
use url::Url;

use crate::config::CredentialStore;
use crate::database::WorkspaceDatabase;

pub const REMOTE_HOSTS_SETTING_KEY: &str = "remote_hosts";
pub const REMOTE_HOST_CREDENTIAL_PREFIX: &str = "remote-host-token:";

const ALLOWED_SCHEMES: [&str; 2] = ["http", "https"];
const RELAY_PATH_PREFIX: &str = "/d/";
const DEVICE_ID_LENGTH: usize = 26;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RemoteHostKind {
    Lan,
    Relay,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteHost {
    pub id: String,
    pub name: String,
    pub kind: RemoteHostKind,
    /// Normalized base URL, always ending with `/`: `http(s)://host[:port]/` or
    /// `http(s)://relay[:port]/d/<deviceId>/`.
    pub url: String,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default)]
    pub group: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub sort_order: i32,
    pub created_at: i64,
    #[serde(default)]
    pub last_connected_at: Option<i64>,
    /// Only a local user can pin a certificate, and only for this exact base URL.
    #[serde(default)]
    pub certificate_fingerprint: Option<String>,
}

/// What the edit dialog sends when creating or updating a host.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRemoteHostRequest {
    pub id: Option<String>,
    pub name: String,
    pub url: String,
    /// `None` or blank when editing an existing host without replacing its token.
    pub token: Option<String>,
    #[serde(default)]
    pub group: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
}

/// Normalized target URL together with whether it points at a relay device path or a direct host.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedHostUrl {
    pub url: String,
    pub kind: RemoteHostKind,
    /// Value suitable for the `Origin` header (`scheme://host[:port]`).
    pub origin: String,
    pub secure: bool,
    pub fingerprint: Option<String>,
}

impl RemoteHost {
    pub fn target(&self) -> Result<NormalizedHostUrl, String> {
        let mut target = normalize_host_url(&self.url)?;
        if let Some(pin) = &self.certificate_fingerprint {
            if !target.secure {
                return Err("Certificate pinning requires HTTPS.".into());
            }
            target.fingerprint = Some(crate::remote::settings::normalized_fingerprint(pin)?);
        }
        Ok(target)
    }
}

/// Validates and canonicalizes a remote Termexo base URL.
///
/// Accepts either `http(s)://host[:port][/]` (direct LAN / subdomain relay) or
/// `http(s)://host[:port]/d/<deviceId>[/]` (path-based relay). Strips any `#token=…` or `?token=…`
/// a user left in the address field so a token never lands in `app_settings`.
pub fn normalize_host_url(raw: &str) -> Result<NormalizedHostUrl, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Enter a remote host address.".into());
    }
    let parsed = Url::parse(trimmed).map_err(|_| "Invalid remote URL.".to_string())?;
    if !ALLOWED_SCHEMES.contains(&parsed.scheme()) {
        return Err("Start the remote URL with http:// or https://.".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Remove credentials from the remote URL.".into());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "Missing remote hostname.".to_string())?;
    let origin = match parsed.port() {
        Some(port) => format!("{}://{host}:{port}", parsed.scheme()),
        None => format!("{}://{host}", parsed.scheme()),
    };
    let (path, kind) = classify_path(parsed.path())?;
    Ok(NormalizedHostUrl {
        url: format!("{origin}{path}"),
        kind,
        origin,
        secure: parsed.scheme() == "https",
        fingerprint: None,
    })
}

fn classify_path(raw_path: &str) -> Result<(String, RemoteHostKind), String> {
    let trimmed = raw_path.trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(("/".to_string(), RemoteHostKind::Lan));
    }
    if let Some(rest) = trimmed.strip_prefix(RELAY_PATH_PREFIX) {
        if is_valid_device_id(rest) {
            return Ok((format!("{RELAY_PATH_PREFIX}{rest}/"), RemoteHostKind::Relay));
        }
    }
    Err("Leave the path empty or use the relay path /d/<device-id>/.".into())
}

fn is_valid_device_id(candidate: &str) -> bool {
    candidate.len() == DEVICE_ID_LENGTH
        && candidate
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
}

pub fn credential_target(host_id: &str) -> String {
    format!("{REMOTE_HOST_CREDENTIAL_PREFIX}{host_id}")
}

pub fn load_hosts(database: &WorkspaceDatabase) -> Vec<RemoteHost> {
    let stored = match database.read_app_setting(REMOTE_HOSTS_SETTING_KEY) {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(%error, "Could not read remote hosts. Starting with an empty list");
            return Vec::new();
        }
    };
    let mut hosts: Vec<RemoteHost> = stored
        .and_then(|value| match serde_json::from_str(&value) {
            Ok(list) => Some(list),
            Err(error) => {
                tracing::warn!(%error, "Invalid remote hosts. Starting with an empty list");
                None
            }
        })
        .unwrap_or_default();
    hosts.sort_by(|left, right| {
        left.sort_order
            .cmp(&right.sort_order)
            .then_with(|| left.created_at.cmp(&right.created_at))
    });
    hosts
}

pub fn store_hosts(database: &WorkspaceDatabase, hosts: &[RemoteHost]) -> Result<(), String> {
    let value =
        serde_json::to_string(hosts).map_err(|error| format!("Could not serialize remote hosts: {error}"))?;
    database
        .write_app_setting(REMOTE_HOSTS_SETTING_KEY, &value)
        .map_err(|error| format!("Could not save remote hosts: {error}"))
}

pub fn read_token(credentials: &CredentialStore, host_id: &str) -> Result<Option<String>, String> {
    credentials
        .get_optional(&credential_target(host_id))
        .map_err(|error| format!("Could not read remote host token: {error}"))
}

pub fn write_token(
    credentials: &CredentialStore,
    host_id: &str,
    token: &str,
) -> Result<(), String> {
    credentials
        .set(&credential_target(host_id), token)
        .map_err(|error| format!("Could not save remote host token: {error}"))
}

pub fn delete_token(credentials: &CredentialStore, host_id: &str) {
    credentials.delete(&credential_target(host_id));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_hosts_start_unpinned_and_only_the_selected_host_keeps_the_pin_on_restart() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("settings.db");
        let db = WorkspaceDatabase::open(path.clone()).unwrap();
        let previous = r#"[
            {"id":"a","name":"local","kind":"lan","url":"https://192.168.1.20:7420/","createdAt":1},
            {"id":"b","name":"copy","kind":"lan","url":"https://192.168.1.20:7420/","createdAt":2}
        ]"#;
        db.write_app_setting(REMOTE_HOSTS_SETTING_KEY, previous)
            .unwrap();
        let mut hosts = load_hosts(&db);
        assert_eq!(hosts.len(), 2);
        assert!(hosts
            .iter()
            .all(|host| host.target().unwrap().fingerprint.is_none()));
        hosts[0].certificate_fingerprint = Some("ad".repeat(32));
        store_hosts(&db, &hosts).unwrap();
        drop(db);
        let mut stored = load_hosts(&WorkspaceDatabase::open(path).unwrap());
        assert_eq!(stored, hosts);
        assert_eq!(
            stored[0].target().unwrap().fingerprint,
            Some("ad".repeat(32))
        );
        assert!(stored[1].target().unwrap().fingerprint.is_none());
        stored[0].url = "http://192.168.1.20:7420/".into();
        assert!(stored[0].target().is_err());
        stored[1].certificate_fingerprint = Some("invalid".into());
        assert!(stored[1].target().is_err());
    }

    #[test]
    fn normalizes_lan_addresses_and_strips_any_pasted_token() {
        let parsed =
            normalize_host_url("https://192.168.1.20:7420/#token=secret").expect("valid LAN URL");

        assert_eq!(parsed.url, "https://192.168.1.20:7420/");
        assert_eq!(parsed.origin, "https://192.168.1.20:7420");
        assert_eq!(parsed.kind, RemoteHostKind::Lan);
        assert!(parsed.secure);
    }

    #[test]
    fn recognizes_a_relay_device_path_and_adds_its_trailing_slash() {
        let parsed = normalize_host_url("https://relay.example.com/d/abcdefghijklmnopqrstuvwxyz")
            .expect("valid relay device URL");

        assert_eq!(
            parsed.url,
            "https://relay.example.com/d/abcdefghijklmnopqrstuvwxyz/"
        );
        assert_eq!(parsed.origin, "https://relay.example.com");
        assert_eq!(parsed.kind, RemoteHostKind::Relay);
    }

    #[test]
    fn refuses_unknown_schemes_and_arbitrary_paths() {
        assert!(normalize_host_url("ws://192.168.1.20:7420/").is_err());
        assert!(normalize_host_url("https://192.168.1.20:7420/other").is_err());
        assert!(normalize_host_url("https://relay.example.com/d/TOO-SHORT/").is_err());
    }
}
