import type { TerminalSession } from './workspace.models';

/** Who gave the name. One typed by hand is never suggested over. */
export type ConversationNameSource = 'user' | 'agent' | 'accepted';

/** The name and color a person gave a conversation, wherever it is opened. */
export interface ConversationLabel {
  agentType: string;
  nativeSessionId: string;
  name?: string;
  nameSource?: ConversationNameSource;
  color?: string;
  /** User messages the conversation had when a name was last suggested for it. */
  checkedMessages: number;
  /** Suggestions turned down in a row. */
  declined: number;
  /** The last name turned down, so the same topic is not offered again. */
  declinedName?: string;
  updatedAt: number;
}

export interface PaneColor {
  id: string;
  value: string;
}

/** Light enough to read on the dark header, far enough apart to tell at a glance. */
export const PANE_COLORS: readonly PaneColor[] = [
  { id: 'red', value: '#f2777a' },
  { id: 'orange', value: '#f59e52' },
  { id: 'yellow', value: '#ecc94b' },
  { id: 'green', value: '#5ec98a' },
  { id: 'teal', value: '#3fc1c9' },
  { id: 'blue', value: '#5b9cf5' },
  { id: 'purple', value: '#a78bfa' },
  { id: 'pink', value: '#f07ab8' },
];

/** Longest name that still reads as a title in a pane header. */
const MAX_NAME_LENGTH = 60;

/** One short line of plain text. Blank when nothing is left. */
export function cleanConversationName(value: string): string {
  const line = value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return [...line].slice(0, MAX_NAME_LENGTH).join('').trim();
}

/**
 * Identifies the conversation in a pane, or null while its agent has not reported one yet.
 * A plain shell has no conversation, so the pane itself stands in for it.
 */
export function conversationKey(
  terminal: Pick<TerminalSession, 'id' | 'agentType' | 'nativeSessionId'>,
): string | null {
  const id = terminal.agentType === 'shell' ? terminal.id : terminal.nativeSessionId?.trim();
  return id ? `${terminal.agentType}:${id}` : null;
}

/** Claude's own Remote Control opens one conversation at a time; no other agent's terminal has it. */
export function canOpenOnPhone(terminal: TerminalSession): boolean {
  return terminal.agentType === 'claude' && !terminal.accountLogin && !terminal.commonActionId;
}
