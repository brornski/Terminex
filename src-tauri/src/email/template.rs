use super::{events::Notice, transport::Content};
use crate::{
    remote::mail_links::{Link, MINUTES},
    third_party_notifications::content::NotificationKind as Kind,
};

fn escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
pub(super) fn label(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(*c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
        })
        .take(86)
        .collect()
}

pub(super) fn render(
    notice: Option<&Notice>,
    link: Option<&Link>,
    _english: bool,
    links_enabled: bool,
) -> Content {
    let (heading, description, color) = match notice.map(|n| n.kind) {
        None => (
            "Test email",
            "Delivery works. This mailbox can receive Termexo notifications.",
            "#087e67",
        ),
        Some(Kind::Input) => (
            "Waiting for input",
            "Your agent needs a reply to continue.",
            "#0369a1",
        ),
        Some(Kind::Approval) => (
            "Approval requested",
            "Review the request in the terminal. Opening the link does not approve it.",
            "#a85908",
        ),
        Some(Kind::Error) => (
            "Needs attention",
            "The task encountered an error or a rate limit. Check the terminal for details.",
            "#ba3636",
        ),
        Some(Kind::Completed) => (
            "Task complete",
            "The task has finished. You can review the result.",
            "#087e67",
        ),
    };
    let context = notice
        .map(|n| {
            [&n.workspace, &n.name, &n.agent]
                .iter()
                .map(|v| label(v))
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" · ")
        })
        .unwrap_or_default();
    let mut subject = format!("Termexo · {heading}");
    if !context.is_empty() {
        subject.push_str(" · ");
        subject.push_str(&context);
    }
    let mut plain = format!("{subject}\n\n{description}");
    let action = "Open terminal and reply";
    let hint = if link.is_some() {
        format!("One-time link, valid for {MINUTES} minutes. Anyone with this link can view and type in this terminal. Do not forward it.")
    } else if notice.is_none() {
        "This test contains no terminal access link."
        .to_string()
    } else if links_enabled {
        "No secure address or live terminal is available. Open Termexo on the host."
        .to_string()
    } else {
        "Open Termexo on the host to see details."
        .to_string()
    };
    let button = if let Some(link) = link {
        plain.push_str(&format!("\n\n{action}\n{}", link.url));
        format!(
            r#"<p style="margin:24px 0"><a href="{}" style="display:inline-block;padding:14px 24px;background:#0976be;color:white;border-radius:9px;text-decoration:none;font-weight:600">{action} &#8594;</a></p>"#,
            escape(&link.url)
        )
    } else {
        String::new()
    };
    let footer = "Replies to this email do not reach the terminal.";
    plain.push_str(&format!("\n\n{hint}\n{footer}"));
    let context = escape(&context);
    let lang = "en";
    let html = format!(
        r#"<!doctype html><html lang="{lang}"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#edf3f8;color:#142839;font:16px/1.6 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif">
<div style="margin:auto;max-width:520px;border:1px solid #dae5ec;border-radius:16px;background:white;overflow:hidden">
<div style="background:#122535;color:#fff;font:bold 17px/1.5 monospace;padding:16px 24px"><span style="color:#62d8fa">&gt;_</span> Termexo</div>
<div style="padding:24px"><h1 style="margin:0;font-size:23px;line-height:1.4;color:{color}">{heading}</h1>
<p style="font-weight:600;overflow-wrap:anywhere;margin:12px 0">{context}</p>
<p style="color:#41576b;margin:8px 0">{description}</p>{button}
<div style="margin-top:22px;padding-top:15px;border-top:1px solid #dce6ee;font-size:13px;color:#516778">{hint}<br>{footer}</div></div></div></body></html>"#
    );
    Content {
        subject,
        plain,
        html,
    }
}
