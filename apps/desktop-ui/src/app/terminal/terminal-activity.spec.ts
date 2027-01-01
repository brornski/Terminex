import { readActivity, readFinished } from './terminal-activity';

describe('terminal activity', () => {
  it('reads the line Claude Code shows while it works', () => {
    expect(
      readActivity([
        '● Reading the file',
        '',
        '* Transmuting… (3m 4s · ↓ 1.0k tokens · thinking with xhigh effort)',
        '',
        '╭──────────╮',
        '│ >        │',
      ]),
    ).toEqual({
      doing: 'Transmuting…',
      details: ['3m 4s', '↓ 1.0k tokens', 'thinking with xhigh effort'],
    });
  });

  it('reads Codex, and leaves out key hints', () => {
    expect(readActivity(['• Working (1m 12s • esc to interrupt)'])).toEqual({
      doing: 'Working',
      details: ['1m 12s'],
    });
    expect(readActivity(['✻ Pondering… (esc to interrupt · 12s · ↑ 340 tokens)'])?.details).toEqual([
      '12s',
      '↑ 340 tokens',
    ]);
  });

  it('reads a line without numbers yet, one cut off by a narrow pane, and a task as the verb', () => {
    expect(readActivity(['✽ Brewing…'])).toEqual({ doing: 'Brewing…', details: [] });
    expect(readActivity(['✶ Brewing… (59s · ↓ 1.2k tokens · thinking'])?.details).toEqual([
      '59s',
      '↓ 1.2k tokens',
      'thinking',
    ]);
    expect(readActivity(['✢ Fixing the login page… (2h 3m 9s)'])?.doing).toBe('Fixing the login page…');
  });

  it('takes the newest line and ignores bullets in an answer', () => {
    expect(readActivity(['* Old… (9s)', '* New… (10s)'])?.doing).toBe('New…');
    expect(readActivity(['• The first point (see below)', '* a list item', 'Working (3s)'])).toBeNull();
    expect(readActivity([])).toBeNull();
  });

  it('reads how long the last turn took', () => {
    expect(readFinished(['✻ Brewed for 3m 4s', '', '> '])).toBe('Brewed for 3m 4s');
    expect(readFinished(['✻ Cooked for 14s · done 2:31 PM', '❯ '])).toBe('Cooked for 14s');
    expect(readFinished(['✻ Wait for 3 people to answer'])).toBeNull();
  });
});
