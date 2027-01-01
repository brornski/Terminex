//! Channel-independent, bounded plain-text notifications.
use time::{format_description, OffsetDateTime, UtcOffset};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NotificationKind {
    Completed,
    Error,
    Approval,
    Input,
}

impl NotificationKind {
    pub fn parse(key: &str) -> Result<Self, String> {
        match key {
            "completed" => Ok(Self::Completed),
            "error" => Ok(Self::Error),
            "approval" => Ok(Self::Approval),
            "input" => Ok(Self::Input),
            _ => Err("Unsupported notification event.".into()),
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Completed => "Task complete",
            Self::Error => "Error / rate limit",
            Self::Approval => "Waiting for approval",
            Self::Input => "Waiting for input",
        }
    }

    fn guidance(self) -> &'static str {
        match self {
            Self::Completed => "Task complete. Open Terminex to view results.",
            Self::Error => "Agent error or rate limit. Open Terminex to review details.",
            Self::Approval => {
                "The agent needs approval. Review the request in Terminex. This message grants no permissions."
            }
            Self::Input => "The agent needs more information. Open Terminex and reply to continue.",
        }
    }
}

pub struct NotificationContent<'a> {
    pub kind: NotificationKind,
    pub project: &'a str,
    pub task: &'a str,
    pub session: Option<&'a str>,
    pub agent: Option<&'a str>,
    pub model: Option<&'a str>,
    pub branch: Option<&'a str>,
}

/// Use the same timestamp as the durable delivery record. If Windows cannot
/// supply the local offset, explicitly show UTC rather than guessing a timezone.
pub fn format_notification(
    content: &NotificationContent<'_>,
    at_ms: u64,
) -> Result<String, String> {
    let offset = UtcOffset::current_local_offset().unwrap_or(UtcOffset::UTC);
    format_at(content, at_ms, offset)
}

fn format_at(
    content: &NotificationContent<'_>,
    at_ms: u64,
    offset: UtcOffset,
) -> Result<String, String> {
    let at = OffsetDateTime::from_unix_timestamp_nanos(i128::from(at_ms) * 1_000_000)
        .map_err(|_| "Invalid notification time.")?
        .to_offset(offset);
    let description = format_description::parse_borrowed::<3>(
        "[year]-[month]-[day] [hour]:[minute]:[second] UTC[offset_hour sign:mandatory]:[offset_minute]",
    )
    .map_err(|_| "Invalid notification time format.")?;
    let timestamp = at.format(&description).map_err(|_| "Cannot display notification time.")?;
    let project = line(content.project);
    let task = line(content.task);
    let mut rows = vec![
        format!("[Terminex · {}]", content.kind.label()),
        format!("Time: {timestamp}"),
        format!(
            "Project: {}",
            if project.is_empty() {
                "Untitled project"
            } else {
                &project
            }
        ),
        format!(
            "Task: {}",
            if task.is_empty() {
                "Agent session"
            } else {
                &task
            }
        ),
    ];
    let agent = content.agent.map(|key| match key {
        "claude" => "Claude Code",
        "codex" => "Codex CLI",
        "opencode" => "OpenCode",
        "pi" => "Pi Agent",
        "grok" => "Grok Build",
        "antigravity" => "Antigravity",
        "kimi" => "Kimi Code",
        "amp" => "Amp CLI",
        other => other,
    });
    for (label, value) in [
        ("Session", content.session),
        ("Agent", agent),
        ("Model", content.model),
        ("Branch", content.branch),
    ] {
        if let Some(value) = value.map(line).filter(|value| !value.is_empty()) {
            rows.push(format!("{label}: {value}"));
        }
    }
    rows.push(String::new());
    rows.push(content.kind.guidance().into());
    Ok(rows.join("\n"))
}

fn line(value: &str) -> String {
    let plain: String = value
        .chars()
        .map(|character| {
            if character.is_control() {
                ' '
            } else {
                character
            }
        })
        .collect();
    let normalized = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut characters = normalized.chars();
    let mut result: String = characters.by_ref().take(160).collect();
    if characters.next().is_some() {
        result.push('…');
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> NotificationContent<'static> {
        NotificationContent {
            kind: NotificationKind::Completed,
            project: "Termexo",
            task: "修复通知",
            session: Some("Codex CLI 3"),
            agent: Some("codex"),
            model: Some("example-model"),
            branch: Some("main"),
        }
    }

    fn instant() -> u64 {
        (OffsetDateTime::parse(
            "2026-10-24T16:30:45Z",
            &format_description::well_known::Rfc3339,
        )
        .unwrap()
        .unix_timestamp_nanos()
            / 1_000_000) as u64
    }

    #[test]
    fn includes_local_date_timezone_and_available_context() {
        let message =
            format_at(&sample(), instant(), UtcOffset::from_hms(8, 0, 0).unwrap()).unwrap();
        assert_eq!(message, "[Terminex · Task complete]\nTime: 2026-10-25 00:30:45 UTC+08:00\nProject: Termexo\nTask: 修复通知\nSession: Codex CLI 3\nAgent: Codex CLI\nModel: example-model\nBranch: main\n\nTask complete. Open Terminex to view results.");
        let message = format_at(
            &sample(),
            instant(),
            UtcOffset::from_hms(0, -30, 0).unwrap(),
        )
        .unwrap();
        assert!(message.contains("2026-10-24 16:00:45 UTC-00:30"));
        assert!(format_at(&sample(), instant(), UtcOffset::UTC)
            .unwrap()
            .contains("UTC+00:00"));
        assert!(format_at(&sample(), u64::MAX, UtcOffset::UTC).is_err());
    }

    #[test]
    fn gives_event_specific_next_steps_and_keeps_approval_reminder_only() {
        for (key, label, action) in [
            ("completed", "Task complete", "view results"),
            ("error", "Error / rate limit", "review details"),
            ("approval", "Waiting for approval", "grants no permissions"),
            ("input", "Waiting for input", "reply to continue"),
        ] {
            let mut content = sample();
            content.kind = NotificationKind::parse(key).unwrap();
            let message = format_at(&content, instant(), UtcOffset::UTC).unwrap();
            assert!(message.starts_with(&format!("[Terminex · {label}]")));
            assert!(message.contains(action));
        }
        assert!(NotificationKind::parse("execute").is_err());
    }

    #[test]
    fn omits_unknown_metadata_and_keeps_multiline_or_long_names_bounded() {
        let mut content = sample();
        content.project = " Project\n name\t ";
        content.session = None;
        content.agent = None;
        content.model = Some("  ");
        content.branch = None;
        let message = format_at(&content, instant(), UtcOffset::UTC).unwrap();
        assert!(message.contains("Project: Project name\n"));
        for label in ["Session: ", "Agent: ", "Model: ", "Branch: "] {
            assert!(!message.contains(label));
        }
        let long = "长".repeat(3000);
        content.project = &long;
        content.task = &long;
        content.session = Some(&long);
        content.agent = Some(&long);
        content.model = Some(&long);
        content.branch = Some(&long);
        let message = format_at(&content, instant(), UtcOffset::UTC).unwrap();
        assert!(message.chars().count() < 1500);
        assert!(message.contains('…'));
    }
}
