import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import type { TerminalStatus } from '../core/models/workspace.models';
import type { TerminalReport } from '../terminal/terminal-activity';
import { type MinimizedPane, MinimizedPanesComponent } from './minimized-panes';

const pane = (id: string, status: TerminalStatus, more: Partial<MinimizedPane> = {}): MinimizedPane => ({
  key: 'terminal-tab-' + id, label: id, icon: 'brand-claude', tone: 'progress',
  terminal: { id, agent: 'claude', status, statusKey: 'status.waitingApproval' }, ...more,
});
const working: TerminalReport = {
  activity: { doing: 'Transmuting…', details: ['3m 4s', '↓ 1.0k tokens'] }, finished: null,
};

describe('MinimizedPanesComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function mount(panes: MinimizedPane[], report: (id: string) => TerminalReport | null) {
    TestBed.inject(I18nService).setPreference('en');
    const fixture = TestBed.createComponent(MinimizedPanesComponent);
    fixture.componentRef.setInput('panes', panes);
    fixture.componentRef.setInput('report', report);
    fixture.componentRef.setInput('screen', () => ({ cols: 80, fingerprint: 'x', lines: [{ spans: [{ text: 'last words' }] }] }));
    const restored = vi.fn();
    fixture.componentInstance.restored.subscribe(restored);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const text = (id: string) =>
      [...root.querySelectorAll(`[data-minimized="terminal-tab-${id}"] > :not(.mark)`)]
        .map((item) => item.textContent!.trim()).join(' ');
    return { fixture, root, text, restored };
  }

  it('shows the name, the time and the tokens, and keeps them current', () => {
    let report = working;
    const { fixture, text } = mount([pane('Edge', 'THINKING')], () => report);
    expect(text('Edge')).toBe('Edge Transmuting… 3m 4s · ↓ 1.0k tokens');
    report = { activity: { doing: 'Brewing…', details: ['3m 5s'] }, finished: null };
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(text('Edge')).toBe('Edge Brewing… 3m 5s');
  });

  it('says when it is done or needs an answer, whatever is still on the screen', () => {
    const { text } = mount(
      [pane('Done', 'COMPLETED'), pane('Asks', 'WAITING_APPROVAL', { tone: 'attention' })],
      (id) => ({ activity: working.activity, finished: id === 'Done' ? 'Brewed for 3m 4s' : null }),
    );
    expect(text('Done')).toBe('Done Brewed for 3m 4s');
    expect(text('Asks')).toBe('Asks ' + TestBed.inject(I18nService).t('status.waitingApproval'));
  });

  it('comes back with a click', () => {
    const { root, restored } = mount([pane('Edge', 'IDLE')], () => null);
    root.querySelector<HTMLButtonElement>('.chip')!.click();
    expect(restored).toHaveBeenCalledExactlyOnceWith('terminal-tab-Edge');
  });

  it('opens a small window under the mouse and closes it when the mouse leaves', () => {
    const { fixture, root } = mount([pane('Edge', 'IDLE')], () => null);
    const chip = root.querySelector('.chip')!;
    chip.dispatchEvent(new MouseEvent('pointerenter'));
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(root.querySelector('.mini-window')!.textContent).toContain('last words');
    chip.dispatchEvent(new MouseEvent('pointerleave'));
    fixture.detectChanges();
    expect(root.querySelector('.mini-window')).toBeNull();
  });
});
