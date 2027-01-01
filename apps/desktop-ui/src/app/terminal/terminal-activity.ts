import type { IBuffer } from '@xterm/xterm';

/** What an agent says about the turn it is in, read from its own line on the screen. */
export interface TerminalActivity {
  /** "Transmuting…" */
  readonly doing: string;
  /** "3m 4s", "↓ 1.0k tokens", "thinking with xhigh effort" */
  readonly details: readonly string[];
}

export interface TerminalReport {
  readonly activity: TerminalActivity | null;
  /** How long the last turn took, once it is over. */
  readonly finished: string | null;
}

/** Claude Code turns these marks while it works; Codex shows a bullet. */
const WORKING = /^\s*[·•◦✢✳✶✻✽*]\s+([^()]{2,90}?)\s*(?:\(([^()]*)\)?)?\s*$/u;
const FINISHED = /^\s*[✢✳✶✻✽*]\s+(\p{L}+ for \d+[hms](?: ?\d+[hms])*)(?:\s+[·•]\s.*)?$/u;
const TIME = /^(?:\d+h ?)?(?:\d+m ?)?(?:\d+s)?$/;
/** Key hints around the numbers. They mean nothing where the keys do not work. */
const HINT = /\b(?:to interrupt|to expand|to hide|to show)\b|^(?:esc|ctrl|shift|alt)\b/i;

/** The newest working line, as in "* Transmuting… (3m 4s · ↓ 1.0k tokens)". */
export function readActivity(lines: readonly string[]): TerminalActivity | null {
  for (let index = lines.length - 1; index >= 0; --index) {
    const match = WORKING.exec(lines[index]);
    if (!match) continue;
    const details = (match[2] ?? '')
      .split(/\s+[·•]\s+/)
      .map((detail) => detail.trim())
      .filter(Boolean);
    const timed = details.some((detail) => TIME.test(detail));
    // Without the ellipsis or a running time it is a bullet in an answer.
    if (!match[1].endsWith('…') && !timed) continue;
    return { doing: match[1], details: details.filter((detail) => !HINT.test(detail)) };
  }
  return null;
}

/** "Brewed for 3m 4s", which Claude Code leaves behind after a turn, "· done 2:31 PM" behind it. */
export function readFinished(lines: readonly string[]): string | null {
  for (let index = lines.length - 1; index >= 0; --index) {
    const match = FINISHED.exec(lines[index]);
    if (match) return match[1];
  }
  return null;
}

/** The rows on screen, without what has scrolled away. */
export function screenLines(buffer: IBuffer, rows: number): string[] {
  const lines: string[] = [];
  for (let row = buffer.baseY; row < buffer.baseY + rows; ++row) {
    lines.push(buffer.getLine(row)?.translateToString(true) ?? '');
  }
  return lines;
}
