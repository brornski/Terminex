//! Lets the agent in a pane name its own conversation when the person asks for it.
//!
//! Every session start answers with [`session_start_output`], which tells the agent how. A launch
//! option would not do: both agents keep the instructions a conversation began with, so one that
//! is resumed would never hear of it. The agent runs `name-pane`, which finds its pane through
//! the variables below and only records an event; the app applies it.

use std::path::Path;

use serde_json::json;

use super::append_stored_event;

const SESSION_START: &str = "SessionStart";
const PANE_ID: &str = "TERMEXO_PANE_ID";
const PANE_AGENT: &str = "TERMEXO_PANE_AGENT";
const PANE_EVENTS: &str = "TERMEXO_PANE_EVENTS";
/// Codex reports through a script on Windows, which prints this as it is.
pub(super) const START_OUTPUT: &str = "TERMEXO_SESSION_START_OUTPUT";

/// Marks the event in the spool. Neither agent's hooks send this field.
pub(super) const PANE_NAME_FIELD: &str = "termexo_pane_name";
pub(super) const PANE_NAMED_EVENT: &str = "pane.named";

/// What a session-start hook prints. Both agents add `additionalContext` to the conversation.
pub(super) fn session_start_output(executable: &Path) -> String {
    // Forward slashes work in PowerShell, cmd and Git Bash alike.
    let program = executable.to_string_lossy().replace('\\', "/");
    let context = format!(
        "This session runs in a Termexo pane that shows a name. Only when the user asks to name or \
         rename this conversation, chat, session, pane or tab: pick a plain title of 2 to 5 words \
         for what it is about now, or take the name they give, and run the program {program} with \
         the arguments name-pane and then the title. Then tell them the new name in one short \
         sentence."
    );
    json!({ "hookSpecificOutput": {
        "hookEventName": SESSION_START, "additionalContext": context,
    } })
    .to_string()
}

pub(super) fn is_session_start(payload: &serde_json::Value) -> bool {
    payload.get("hook_event_name").and_then(serde_json::Value::as_str) == Some(SESSION_START)
}

/// Variables that let `name-pane` find its pane from anywhere inside it.
pub(super) fn environment(
    executable: &Path,
    event_file: &Path,
    terminal_id: &str,
    agent_type: &str,
) -> Vec<(String, String)> {
    vec![
        (PANE_ID.into(), terminal_id.into()),
        (PANE_AGENT.into(), agent_type.into()),
        (PANE_EVENTS.into(), event_file.to_string_lossy().into_owned()),
        (START_OUTPUT.into(), session_start_output(executable)),
    ]
}

/// `name-pane <title>`: the words may arrive as one argument or as several.
pub fn name_pane_from_cli() -> Result<String, String> {
    let words = std::env::args().skip(2).collect::<Vec<_>>();
    name_pane(&words, |name| std::env::var(name).ok())
}

fn name_pane(
    words: &[String],
    variable: impl Fn(&str) -> Option<String>,
) -> Result<String, String> {
    let name = crate::database::conversation_labels::clean_name(&words.join(" "))
        .ok_or("Give the pane a name: name-pane <title>")?;
    let (Some(terminal_id), Some(agent), Some(events)) =
        (variable(PANE_ID), variable(PANE_AGENT), variable(PANE_EVENTS))
    else {
        return Err("This is not running inside a Terminex pane, so there is nothing to name.".into());
    };
    append_stored_event(&events, terminal_id, &agent, json!({ PANE_NAME_FIELD: name }))
        .map_err(|error| error.to_string())?;
    Ok(name)
}

#[cfg(test)]
mod tests {
    use super::super::{map_hook_event, StoredHookEvent};
    use super::*;

    fn words(value: &str) -> Vec<String> {
        value.split(' ').map(str::to_owned).collect()
    }

    #[test]
    fn name_pane_appends_one_event() {
        let folder = tempfile::tempdir().unwrap();
        let events = folder.path().join("events.jsonl");
        for agent in ["claude", "codex"] {
            let variables = environment(Path::new("C:/app/termexo.exe"), &events, "pane-1", agent);
            let variable = |name: &str| {
                variables.iter().find(|(key, _)| key == name).map(|(_, value)| value.clone())
            };
            assert!(variable(START_OUTPUT).unwrap().contains("C:/app/termexo.exe with the"));
            assert_eq!(name_pane(&words("Azure  setup\n for Navi"), variable).unwrap(), "Azure setup for Navi");

            let spool = std::fs::read_to_string(&events).unwrap();
            assert_eq!(spool.lines().count(), 1);
            let event = map_hook_event(serde_json::from_str::<StoredHookEvent>(&spool).unwrap());
            assert_eq!(event.event_type, PANE_NAMED_EVENT);
            assert_eq!((event.agent_type.as_str(), event.terminal_id.as_str()), (agent, "pane-1"));
            assert_eq!(event.detail, json!({ "name": "Azure setup for Navi" }));
            assert_eq!(event.native_session_id, None);
            std::fs::remove_file(&events).unwrap();
        }
    }

    #[test]
    fn name_pane_outside_a_pane_fails_with_a_message() {
        assert!(name_pane(&words("Azure setup"), |_| None).unwrap_err().contains("not running inside"));
        assert!(name_pane(&[], |_| Some("x".into())).unwrap_err().contains("name-pane <title>"));
    }

    #[test]
    fn only_a_session_start_carries_the_instruction() {
        let output = session_start_output(Path::new("C:\\Program Files\\T\\termexo.exe"));
        let output: serde_json::Value = serde_json::from_str(&output).unwrap();
        let hook = &output["hookSpecificOutput"];
        assert_eq!(hook["hookEventName"], "SessionStart");
        let context = hook["additionalContext"].as_str().unwrap();
        assert!(context.contains("run the program C:/Program Files/T/termexo.exe with"));
        assert!(is_session_start(&json!({ "hook_event_name": "SessionStart", "source": "resume" })));
        assert!(!is_session_start(&json!({ "hook_event_name": "Stop" })));
        assert!(!is_session_start(&json!({ "raw": "x" })));
    }
}
