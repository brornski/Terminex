//! The name and color a person gave a conversation.
//!
//! They belong to the conversation and not to the pane showing it, so they are keyed by the
//! agent's own conversation id and come back wherever that conversation is resumed.

use serde::{Deserialize, Serialize};

use rusqlite::params;

use super::{lock_recovering_database, unix_timestamp_millis, DatabaseError, WorkspaceDatabase};
use crate::runtime::{AppHandle, State};

/// Longest name that still reads as a title in a pane header.
const MAX_NAME_CHARS: usize = 60;

/// Tells every window about a new name or color, so a popped-out pane shows it too.
const CHANGED_EVENT: &str = "conversation-label-changed";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NameSource {
    /// Typed by hand. Never suggested over.
    User,
    /// Given by the agent when it was asked to name its conversation.
    Agent,
    /// Suggested by Termexo and accepted.
    Accepted,
}

impl NameSource {
    fn key(&self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Agent => "agent",
            Self::Accepted => "accepted",
        }
    }

    fn parse(key: &str) -> Option<Self> {
        [Self::User, Self::Agent, Self::Accepted]
            .into_iter()
            .find(|source| source.key() == key)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationLabel {
    pub agent_type: String,
    pub native_session_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name_source: Option<NameSource>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// User messages the conversation had when a name was last suggested for it.
    #[serde(default)]
    pub checked_messages: u32,
    /// Suggestions turned down in a row.
    #[serde(default)]
    pub declined: u32,
    /// The last name turned down, so the same topic is not offered again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub declined_name: Option<String>,
    #[serde(default)]
    pub updated_at: i64,
}

/// One short line of plain text, or nothing when no text is left.
pub fn clean_name(value: &str) -> Option<String> {
    let printable: String = value
        .chars()
        .filter(|character| character.is_whitespace() || !character.is_control())
        .collect();
    let line = printable.split_whitespace().collect::<Vec<_>>().join(" ");
    let unquoted = line
        .strip_prefix('"')
        .and_then(|rest| rest.strip_suffix('"'))
        .unwrap_or(&line)
        .trim();
    let short: String = unquoted.chars().take(MAX_NAME_CHARS).collect();
    let short = short.trim_end();
    (!short.is_empty()).then(|| short.to_owned())
}

/// `#rrggbb` in lower case. Anything else would reach a style attribute.
fn clean_color(value: &str) -> Option<String> {
    let color = value.trim().to_ascii_lowercase();
    let digits = color.strip_prefix('#')?;
    (digits.len() == 6 && digits.bytes().all(|byte| byte.is_ascii_hexdigit())).then_some(color)
}

#[crate::runtime::command(async)]
pub fn list_conversation_labels(
    database: State<'_, WorkspaceDatabase>,
) -> Result<Vec<ConversationLabel>, String> {
    database
        .list_conversation_labels()
        .map_err(|error| error.to_string())
}

#[crate::runtime::command(async)]
pub fn save_conversation_label(
    label: ConversationLabel,
    app: AppHandle,
    database: State<'_, WorkspaceDatabase>,
) -> Result<ConversationLabel, String> {
    let saved = database
        .save_conversation_label(label)
        .map_err(|error| error.to_string())?;
    crate::runtime::emit_local(&app, CHANGED_EVENT, &saved);
    Ok(saved)
}

impl WorkspaceDatabase {
    pub fn list_conversation_labels(&self) -> Result<Vec<ConversationLabel>, DatabaseError> {
        let connection = lock_recovering_database(&self.connection);
        let mut statement = connection.prepare(
            "SELECT agent_type, native_session_id, name, name_source, color, checked_messages,
                    declined, declined_name, updated_at
             FROM conversation_labels ORDER BY updated_at DESC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(ConversationLabel {
                agent_type: row.get(0)?,
                native_session_id: row.get(1)?,
                name: row.get(2)?,
                name_source: row
                    .get::<_, Option<String>>(3)?
                    .as_deref()
                    .and_then(NameSource::parse),
                color: row.get(4)?,
                checked_messages: row.get(5)?,
                declined: row.get(6)?,
                declined_name: row.get(7)?,
                updated_at: row.get(8)?,
            })
        })?;
        rows.collect::<Result<_, _>>().map_err(DatabaseError::from)
    }

    /// Stores the label as given and returns what was kept after cleaning.
    pub fn save_conversation_label(
        &self,
        mut label: ConversationLabel,
    ) -> Result<ConversationLabel, DatabaseError> {
        label.name = label.name.as_deref().and_then(clean_name);
        if label.name.is_none() {
            label.name_source = None;
        }
        label.declined_name = label.declined_name.as_deref().and_then(clean_name);
        label.color = label.color.as_deref().and_then(clean_color);
        if label.updated_at <= 0 {
            label.updated_at = unix_timestamp_millis();
        }
        lock_recovering_database(&self.connection).execute(
            "INSERT INTO conversation_labels (agent_type, native_session_id, name, name_source,
                                              color, checked_messages, declined, declined_name,
                                              updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(agent_type, native_session_id) DO UPDATE SET
                 name = excluded.name,
                 name_source = excluded.name_source,
                 color = excluded.color,
                 checked_messages = excluded.checked_messages,
                 declined = excluded.declined,
                 declined_name = excluded.declined_name,
                 updated_at = excluded.updated_at",
            params![
                label.agent_type,
                label.native_session_id,
                label.name,
                label.name_source.as_ref().map(NameSource::key),
                label.color,
                label.checked_messages,
                label.declined,
                label.declined_name,
                label.updated_at,
            ],
        )?;
        Ok(label)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn label(name: Option<&str>, color: Option<&str>) -> ConversationLabel {
        ConversationLabel {
            agent_type: "claude".into(),
            native_session_id: "session-1".into(),
            name: name.map(str::to_owned),
            name_source: name.map(|_| NameSource::User),
            color: color.map(str::to_owned),
            checked_messages: 7,
            declined: 1,
            declined_name: Some("Old idea".into()),
            updated_at: 0,
        }
    }

    #[test]
    fn clean_name_makes_one_short_line() {
        assert_eq!(
            clean_name(" \"Azure\n  setup\" ").as_deref(),
            Some("Azure setup")
        );
        assert_eq!(clean_name("\u{1b}[31mRed\u{7} pane").as_deref(), Some("[31mRed pane"));
        assert_eq!(clean_name(" \n\t\"\" "), None);
        assert_eq!(clean_name("Alex's \"big\" plan").as_deref(), Some("Alex's \"big\" plan"));
        let long = clean_name(&"🦷é".repeat(250)).unwrap();
        assert_eq!(long.chars().count(), MAX_NAME_CHARS);
        assert!(long.starts_with("🦷é"));
    }

    #[test]
    fn label_round_trips_and_updates() {
        let folder = tempfile::tempdir().unwrap();
        let database = WorkspaceDatabase::open(folder.path().join("labels.db")).unwrap();
        assert!(database.list_conversation_labels().unwrap().is_empty());

        let saved = database
            .save_conversation_label(label(Some("  Azure setup "), Some("#58C7A0")))
            .unwrap();
        assert_eq!(saved.name.as_deref(), Some("Azure setup"));
        assert_eq!(saved.color.as_deref(), Some("#58c7a0"));
        assert!(saved.updated_at > 0);
        assert_eq!(database.list_conversation_labels().unwrap(), vec![saved]);

        database.save_conversation_label(label(None, None)).unwrap();
        let listed = database.list_conversation_labels().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!((&listed[0].name, &listed[0].name_source, &listed[0].color), (&None, &None, &None));
        assert_eq!((listed[0].checked_messages, listed[0].declined), (7, 1));
    }

    #[test]
    fn opening_twice_keeps_labels() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("labels.db");
        WorkspaceDatabase::open(path.clone())
            .unwrap()
            .save_conversation_label(label(Some("Kept"), None))
            .unwrap();
        let labels = WorkspaceDatabase::open(path).unwrap().list_conversation_labels().unwrap();
        assert_eq!(labels[0].name.as_deref(), Some("Kept"));
    }

    #[test]
    fn rejects_a_color_that_is_not_hex() {
        for color in ["red", "#12345", "#12345g", "#123456;background:url(x)", "", "#ééé"] {
            assert_eq!(clean_color(color), None, "{color}");
        }
        assert_eq!(clean_color(" #A78BFA ").as_deref(), Some("#a78bfa"));
    }
}
