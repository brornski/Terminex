import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import type { AgentSession } from '../core/models/agent.models';
import { type ChatSearch, type ChatSearcher, ChatSearchService } from '../core/services/chat-search.service';
import { ChatSearchPanelComponent } from './chat-search-panel';

const session = (id: string) =>
  ({ id, agentType: 'claude', nativeSessionId: id, title: 'Chat ' + id, lastUsedAt: Date.now() }) as AgentSession;

describe('ChatSearchPanelComponent', () => {
  function mount(inputs: Record<string, unknown> = {}) {
    const current = signal<ChatSearch | null>(null);
    const start = vi.fn(async (_query: string, _searcher: ChatSearcher) => undefined);
    TestBed.configureTestingModule({
      providers: [{
        provide: ChatSearchService,
        useValue: {
          current, preferred: signal(null), start, clear: () => current.set(null),
          title: (item: AgentSession) => item.title,
        },
      }],
    });
    TestBed.inject(I18nService).setPreference('en');
    const fixture = TestBed.createComponent(ChatSearchPanelComponent);
    const set = (values: Record<string, unknown>) => {
      for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
    };
    set({ query: 'handy', searchers: ['claude', 'codex'], ...inputs });
    const opened = vi.fn();
    fixture.componentInstance.opened.subscribe(opened);
    const root = fixture.nativeElement as HTMLElement;
    const at = (id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    const click = (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    const show = (change: Partial<ChatSearch>) => {
      current.set({
        query: 'handy', searcher: 'codex', stage: 'done', found: 14, searched: 173, chats: [],
        related: [], unsorted: false, reason: '', ...change,
      });
      fixture.detectChanges();
    };
    return { set, root, at, click, show, start, opened, current };
  }

  it('asks when no name matches, with one button per agent', () => {
    const { root, start, click } = mount();
    expect(root.textContent).toContain('No chat names match “handy”. Search inside your chats?');
    expect([...root.querySelectorAll('[data-searcher]')].map((item) => item.textContent!.trim())).toEqual(['Claude', 'Codex']);
    click('[data-searcher="codex"]');
    expect(start).toHaveBeenCalledExactlyOnceWith('handy', 'codex');
  });

  it('is a small button when names match, and gone without words or agents', () => {
    const { set, root, at, click } = mount({ nameMatches: 2 });
    expect(at('chat-search-offer')).toBeNull();
    click('[data-testid="chat-search-open"]');
    expect(root.textContent).toContain('Search inside your chats for “handy”?');
    set({ query: '  ' });
    expect(root.querySelector('button')).toBeNull();
    set({ query: 'handy', searchers: [] });
    expect(root.querySelector('button')).toBeNull();
  });

  it('takes no for an answer until the words change', () => {
    const { set, at, click } = mount();
    click('[data-testid="chat-search-no"]');
    expect(at('chat-search-offer')).toBeNull();
    expect(at('chat-search-open')).not.toBeNull();
    set({ query: 'handy app' });
    expect(at('chat-search-offer')).not.toBeNull();
  });

  it('shows one match at a time and opens the one that gets a yes', () => {
    const { root, show, at, click, opened } = mount();
    show({ chats: [{ session: session('a'), about: 'You fixed the digits.' }, { session: session('b'), about: '' }] });
    expect(root.textContent).toContain('Best match');
    expect(root.textContent).toContain('Chat a');
    expect(root.textContent).toContain('You fixed the digits.');
    expect(root.textContent).toContain('Open this one?');
    click('[data-testid="chat-search-next"]');
    expect(root.textContent).toContain('Match 2 of 2');
    expect(at('chat-search-next')).toBeNull();
    click('[data-testid="chat-search-yes"]');
    expect(opened).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'b' }));
  });

  it('says when a chat is open already, and when the order is not from the agent', () => {
    const { root, show } = mount({ openElsewhere: () => true });
    show({ chats: [{ session: session('a'), about: '' }], unsorted: true });
    expect(root.textContent).toContain('This one is open right now. Go to it?');
    expect(root.textContent).toContain('Codex did not answer');
  });

  it('shows progress, an empty result and a failure, and forgets a result when the words change', () => {
    const { root, show, set, current } = mount();
    show({ stage: 'reading' });
    expect(root.textContent).toContain('Found 14. Codex is reading the best ones…');
    show({ stage: 'done' });
    expect(root.textContent).toContain('None of your 173 chats say “handy”.');
    show({ stage: 'failed', reason: 'no access' });
    expect(root.textContent).toContain('The search did not work. no access');
    set({ query: 'other' });
    expect(current()).toBeNull();
    expect(root.textContent).toContain('No chat names match “other”');
  });
});
