import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import type { ProviderQuota, QuotaEntry } from '../core/models/agent.models';
import { UsageChipsComponent } from './usage-chips';

const RESET = new Date(2026, 11, 31, 15, 30).getTime();
const NOW = new Date(2026, 11, 31, 14, 45).getTime();
const window = (label: string, percent?: number, resetsAt = RESET): QuotaEntry =>
  ({ label, unit: 'percent', percent, resetsAt });
const quota = (id: string, provider: string, entries: QuotaEntry[], name = provider): ProviderQuota =>
  ({ profileId: id, profileName: name, provider, official: false, entries, checkedAt: 1 });

describe('UsageChipsComponent', () => {
  beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  function mount(quotas: ProviderQuota[], inUse: string[] = []) {
    TestBed.inject(I18nService).setPreference('en');
    const fixture = TestBed.createComponent(UsageChipsComponent);
    fixture.componentRef.setInput('quotas', quotas);
    fixture.componentRef.setInput('inUse', new Set(inUse));
    fixture.detectChanges();
    const chips = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.chip')];
    return { fixture, chips, text: chips.map((chip) => chip.textContent!.replace(/\s+/g, ' ').trim()) };
  }

  it('one chip per account in use with the 5-hour and weekly share', () => {
    const { text } = mount([
      quota('agent:claude', 'Claude Code', [window('5-hour window', 41.6), window('Weekly allowance', 18)]),
      quota('agent:codex', 'Codex', [window('5-hour window', 3), window('7-day window', 60)]),
      quota('glm', 'GLM', [window('5-hour window', 50)]),
      quota('agent:grok', 'Grok Build', [window('Shared weekly allowance', 50)]),
      quota('agent:unused', 'Codex', []),
    ]);
    expect(text).toEqual(['5h 42% 7d 18%', '5h 3% 7d 60%']);
  });

  it('names the accounts only when an agent has more than one', () => {
    const { text } = mount([
      quota('agent:a', 'Claude Code', [window('5-hour window', 1)], 'Work'),
      quota('agent:b', 'Claude Code', [window('5-hour window', 2)], 'Personal'),
      quota('agent:codex', 'Codex', [window('5-hour window', 3)], 'ChatGPT'),
    ]);
    expect(text).toEqual(['Work5h 1% 7d –', 'Personal5h 2% 7d –', '5h 3% 7d –']);
  });

  it('amber from 75, red from 90', () => {
    const levels = [74.4, 75, 89, 90, 100].map((percent) => {
      const { chips } = mount([quota('agent:c', 'Claude Code', [window('5-hour window', percent)])]);
      return chips[0].querySelector('.window')!.getAttribute('data-level');
    });
    expect(levels).toEqual(['normal', 'warn', 'warn', 'danger', 'danger']);
  });

  it('leaves the limit of a single model to the card', () => {
    const { chips, text } = mount([
      quota('agent:c', 'Claude Code', [window('Opus · 每周额度', 92), window('Weekly allowance', 40)]),
    ]);
    expect(text).toEqual(['5h – 7d 40%']);
    expect(chips[0].getAttribute('aria-label')).toContain('Opus · Weekly allowance: 92% used');
  });

  it('unknown usage shows a dash', () => {
    const { chips, text } = mount([quota('agent:c', 'Claude Code', [])], ['agent:c']);
    expect(text).toEqual(['5h – 7d –']);
    expect(chips[0].getAttribute('aria-label')).toBe('Claude\nUsage is not known yet');
  });

  describe('the card', () => {
    const show = (entries: QuotaEntry[], provider = 'Claude Code') => {
      const { fixture, chips } = mount([quota('agent:c', provider, entries)]);
      chips[0].dispatchEvent(new Event('pointerenter'));
      fixture.detectChanges();
      const card = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="usage-card"]');
      const lines = [...card()!.querySelectorAll('header, p')].map((line) =>
        [...(line.children.length > 1 ? line.children : [line])].map((part) => part.textContent!.replace(/\s+/g, ' ').trim()).join(' | '));
      return { fixture, chips, card, lines };
    };

    it('says when both limits reset, with the date of the 7-day one', () => {
      const { lines, fixture, chips, card } = show([
        window('5-hour window', 85), window('Weekly allowance', 87, new Date(2027, 0, 3, 9, 0).getTime()),
      ]);
      expect(lines).toEqual([
        'Claude',
        '5-hour limit | 85% used', 'Resets today at 3:30 PM | in 45m',
        '7-day limit | 87% used', 'Resets Sun, Jan 3 at 9:00 AM | in 2d 18h',
      ]);
      chips[0].dispatchEvent(new Event('pointerleave'));
      fixture.detectChanges();
      expect(card()).toBeNull();
    });

    it('gives the date of a 7-day reset that is today, and of a 5-hour one after midnight', () => {
      expect(show([
        window('5-hour window', 1, new Date(2027, 0, 1, 0, 10).getTime()), window('7-day window', 2),
      ], 'Codex').lines).toEqual([
        'Codex',
        '5-hour limit | 1% used', 'Resets Fri, Jan 1 at 12:10 AM | in 9h 25m',
        '7-day limit | 2% used', 'Resets Thu, Dec 31 at 3:30 PM | in 45m',
      ]);
    });

    it('does not make up a time it was not given or that has passed', () => {
      expect(show([window('5-hour window', 99, NOW - 1000)]).lines).toEqual([
        'Claude', '5-hour limit | 99% used', 'Has reset. The new number is on its way.', '7-day limit | No reading yet',
      ]);
    });
  });
});
