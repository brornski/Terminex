-- The name and color a person gave a conversation. Kept apart from workspaces, so both come back
-- when the conversation is resumed in another pane.
CREATE TABLE IF NOT EXISTS conversation_labels (
    agent_type TEXT NOT NULL,
    native_session_id TEXT NOT NULL,
    name TEXT,
    name_source TEXT,
    color TEXT,
    checked_messages INTEGER NOT NULL DEFAULT 0,
    declined INTEGER NOT NULL DEFAULT 0,
    declined_name TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(agent_type, native_session_id)
);
