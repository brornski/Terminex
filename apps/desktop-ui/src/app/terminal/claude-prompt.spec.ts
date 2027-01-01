import type { IBuffer } from '@xterm/xterm';
import { describe, expect, it } from 'vitest';

import { claudePromptIsEmpty, claudeTakesCommands, typeClaudeCommands } from './claude-prompt';

/** `~` before a character marks it as dim, the way Claude shows a suggestion. */
function screen(text: string, cursorX: number): IBuffer {
  const cells = [...text.matchAll(/(~?)([^~])/g)].map(([, dim, chars]) => ({ dim: !!dim, chars }));
  while (cells.length < 40) cells.push({ dim: false, chars: ' ' });
  const line = {
    length: cells.length,
    getCell: (x: number) => ({ getChars: () => cells[x].chars, isDim: () => (cells[x].dim ? 1 : 0) }),
    translateToString: (_trim: boolean, from: number, to: number) =>
      cells.slice(from, to).map((cell) => cell.chars).join(''),
  };
  return { baseY: 100, cursorY: 5, cursorX, getLine: (y: number) => (y === 105 ? line : undefined) } as unknown as IBuffer;
}
const dim = (text: string) => [...text].map((letter) => `~${letter}`).join('');

describe('claudePromptIsEmpty', () => {
  it('knows an empty prompt, with or without a greyed-out suggestion', () => {
    expect(claudePromptIsEmpty(screen('❯ ', 2))).toBe(true);
    expect(claudePromptIsEmpty(screen('> ', 2))).toBe(true);
    expect(claudePromptIsEmpty(screen(`❯ ${dim('try "fix the tests"')}`, 2))).toBe(true);
    expect(claudePromptIsEmpty(screen(`❯ t${dim('ry this')}`, 2))).toBe(true);
  });

  it('leaves a half-typed message alone, wherever the cursor is in it', () => {
    expect(claudePromptIsEmpty(screen('❯ hello', 7))).toBe(false);
    expect(claudePromptIsEmpty(screen('❯ hello', 2))).toBe(false);
    expect(claudePromptIsEmpty(screen('  second line', 13))).toBe(false);
    expect(claudePromptIsEmpty(screen('', 0))).toBe(false);
  });

  it('never takes a question for the prompt', () => {
    expect(claudePromptIsEmpty(screen('❯ 1. Yes', 2))).toBe(false);
    expect(claudePromptIsEmpty(screen('❯ 1. Yes', 0))).toBe(false);
  });
});

it('takes no command during a turn, although the prompt looks empty then', () => {
  const empty = screen('❯ ', 2);
  expect(claudeTakesCommands('IDLE', empty)).toBe(true);
  expect(claudeTakesCommands('COMPLETED', empty)).toBe(true);
  expect(claudeTakesCommands('WAITING_INPUT', empty)).toBe(true);
  expect(claudeTakesCommands('THINKING', empty)).toBe(false);
  expect(claudeTakesCommands('WAITING_APPROVAL', empty)).toBe(false);
  expect(claudeTakesCommands('IDLE', screen('❯ hello', 7))).toBe(false);
});

describe('typeClaudeCommands', () => {
  function claude(busyFor: number) {
    const typed: string[] = [];
    let clock = 0;
    let busyUntil = 0;
    return {
      typed,
      run: (commands: string[]) => typeClaudeCommands(
        commands,
        () => clock >= busyUntil,
        async (command) => { typed.push(command); busyUntil = clock + busyFor; },
        async (ms) => { clock += ms; },
      ),
      block: () => { busyUntil = Infinity; },
    };
  }

  it('waits for the prompt to be empty again before the next command', async () => {
    const pane = claude(1500);
    expect(await pane.run(['/rename Tax plan', '/remote-control'])).toBe(true);
    expect(pane.typed).toEqual(['/rename Tax plan', '/remote-control']);
  });

  it('types nothing into a half-written message or an open question', async () => {
    const pane = claude(0);
    pane.block();
    expect(await pane.run(['/rename Tax plan', '/remote-control'])).toBe(false);
    expect(pane.typed).toEqual([]);
  });

  it('gives up on the rest when Claude does not come back', async () => {
    const pane = claude(60_000);
    expect(await pane.run(['/rename Tax plan', '/remote-control'])).toBe(false);
    expect(pane.typed).toEqual(['/rename Tax plan']);
  });
});
