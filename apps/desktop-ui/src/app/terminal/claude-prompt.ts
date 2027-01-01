import type { IBuffer } from '@xterm/xterm';

import type { TerminalStatus } from '../core/models/workspace.models';

/** The mark Claude Code puts in front of what is being typed. */
const PROMPT_MARK = /^\s*[❯>]\s*$/;

/**
 * Whether Claude is waiting at an empty prompt, so a command can be sent without swallowing a
 * half-typed message or answering a question that is open instead of the prompt.
 *
 * Claude greys out a suggested next message there; that text is behind the cursor, not typed.
 */
export function claudePromptIsEmpty(buffer: IBuffer): boolean {
  const line = buffer.getLine(buffer.baseY + buffer.cursorY);
  if (!line) return false;
  const before = line.translateToString(false, 0, buffer.cursorX);
  if (!PROMPT_MARK.test(before)) return false;
  for (let column = buffer.cursorX; column < line.length; ++column) {
    const cell = line.getCell(column);
    // The first cell is under Claude's own drawn cursor, which may not be dim.
    if (cell?.getChars().trim() && !cell.isDim() && column > buffer.cursorX) return false;
  }
  return true;
}

/** In the middle of a turn, or asking for something. */
const BUSY_STATUSES: ReadonlySet<TerminalStatus> = new Set([
  'STARTING', 'RUNNING', 'THINKING', 'WAITING_APPROVAL',
]);

/**
 * The prompt also looks empty in the middle of a turn. A command would then wait there, or its
 * Enter could answer a permission question that opens at that moment.
 */
export function claudeTakesCommands(status: TerminalStatus, buffer: IBuffer): boolean {
  return !BUSY_STATUSES.has(status) && claudePromptIsEmpty(buffer);
}

const STEP_MS = 200;
const LONGEST_WAIT_MS = 6000;

/**
 * Types commands one after the other, each only at an empty prompt.
 *
 * False when Claude did not come back to its prompt in time; the rest is then not typed.
 */
export async function typeClaudeCommands(
  commands: readonly string[],
  isEmpty: () => boolean,
  type: (command: string) => Promise<void>,
  pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<boolean> {
  for (const [index, command] of commands.entries()) {
    // The screen still shows the old prompt for a moment after a command is sent.
    if (index) await pause(3 * STEP_MS);
    for (let waited = 0; index && !isEmpty() && waited < LONGEST_WAIT_MS; waited += STEP_MS) {
      await pause(STEP_MS);
    }
    if (!isEmpty()) return false;
    await type(command);
  }
  return true;
}
