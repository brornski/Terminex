import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentEvent } from '../models/agent.models';
import type { TerminalSession } from '../models/workspace.models';
import { AppStateService } from './app-state.service';
import { ConversationLabelService } from './conversation-label.service';
import { NameSuggestionService } from './name-suggestion.service';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => undefined) }));

describe('NameSuggestionService', () => {
  const runtime = globalThis as unknown as Record<string, unknown>;
  const pane = signal<TerminalSession>({
    id: 'p', name: 'Cynthia', agentType: 'claude', nativeSessionId: 'a', shell: 'pwsh', model: '',
    branch: '', workingDirectory: '/', status: 'COMPLETED',
  });
  let labels: ConversationLabelService;
  let service: NameSuggestionService;
  let answer: { checked: boolean; userMessages: number; name?: string };

  const asked = () => vi.mocked(invoke).mock.calls
    .filter(([command]) => command === 'suggest_conversation_name')
    .map(([, args]) => (args as { request: Record<string, unknown> }).request);
  const finish = (more: Partial<AgentEvent> = {}) =>
    service.observe(pane(), {
      eventKey: crypto.randomUUID(), agentType: 'claude', terminalId: 'p',
      eventType: 'task.completed', detail: {}, createdAt: Date.now() + 1, ...more,
    });
  const finishTimes = async (times: number) => {
    for (let i = 0; i < times; ++i) await finish();
  };

  beforeEach(() => {
    localStorage.clear();
    runtime['__TAURI_INTERNALS__'] = {};
    answer = { checked: true, userMessages: 3, name: 'Azure setup' };
    vi.mocked(invoke).mockReset().mockImplementation(async (command) =>
      command === 'suggest_conversation_name' ? answer : undefined,
    );
    pane.update((item) => ({ ...item, id: 'p', name: 'Cynthia', agentType: 'claude', nativeSessionId: 'a' }));
    TestBed.configureTestingModule({
      providers: [{
        provide: AppStateService,
        useValue: { renameTerminal: (_id: string, name: string) => pane.update((item) => ({ ...item, name })) },
      }],
    });
    labels = TestBed.inject(ConversationLabelService);
    service = TestBed.inject(NameSuggestionService);
  });

  afterEach(() => {
    delete runtime['__TAURI_INTERNALS__'];
    localStorage.clear();
  });

  it('waits until there is enough to go on, then for four more answers', async () => {
    // One message so far and two to go: the answers in between are not worth a look.
    answer = { checked: false, userMessages: 1 };
    await finishTimes(2);
    expect(asked()).toHaveLength(1);
    expect(service.offerFor(pane())).toBeNull();

    answer = { checked: true, userMessages: 3 };
    await finish();
    expect(labels.labelFor(pane())?.checkedMessages).toBe(3);
    await finishTimes(3);
    expect(asked()).toHaveLength(2);
    await finish();
    expect(asked()).toHaveLength(3);
    expect(asked()[2]).toMatchObject({
      agentType: 'claude', nativeSessionId: 'a', currentName: 'Cynthia', checkedMessages: 3,
    });
  });

  it('Yes saves the name', async () => {
    await finish();
    expect(pane().name).toBe('Cynthia');
    expect(service.offerFor(pane())).toBe('Azure setup');
    service.accept(pane());
    expect(pane().name).toBe('Azure setup');
    expect(labels.labelFor(pane())?.nameSource).toBe('accepted');
    expect(service.offerFor(pane())).toBeNull();
  });

  it('never suggests over a typed name, and drops an offer the person overtook', async () => {
    await finish();
    labels.rename(pane(), 'Mine', 'user');
    expect(service.offerFor(pane())).toBeNull();
    await finishTimes(5);
    expect(asked()).toHaveLength(1);
  });

  it('No keeps quiet until the topic changes, twice mutes the conversation', async () => {
    await finish();
    service.decline(pane());
    expect(service.offerFor(pane())).toBeNull();
    expect(pane().name).toBe('Cynthia');

    answer = { checked: true, userMessages: 7, name: 'Tax plan' };
    await finishTimes(4);
    expect(asked()[1]).toMatchObject({ declinedName: 'Azure setup', checkedMessages: 3 });
    expect(service.offerFor(pane())).toBe('Tax plan');
    service.decline(pane());
    await finishTimes(8);
    expect(asked()).toHaveLength(2);

    // Another conversation in the same pane starts with a clean slate.
    pane.update((item) => ({ ...item, nativeSessionId: 'b' }));
    await finish();
    expect(asked()).toHaveLength(3);
  });

  it('shows an offer only for the conversation it was made for', async () => {
    await finish();
    pane.update((item) => ({ ...item, nativeSessionId: 'b' }));
    expect(service.offerFor(pane())).toBeNull();
  });

  it('ignores answers from before the app started, other events and other agents', async () => {
    await finish({ createdAt: Date.now() - 60_000 });
    await finish({ eventType: 'tool.completed' });
    pane.update((item) => ({ ...item, agentType: 'shell' }));
    await finish();
    expect(asked()).toHaveLength(0);
  });

  it('stays quiet after a failure until four more answers', async () => {
    vi.mocked(invoke).mockRejectedValueOnce(new Error('claude is missing'));
    await finish();
    expect(service.offerFor(pane())).toBeNull();
    await finishTimes(3);
    expect(asked()).toHaveLength(1);
    await finish();
    expect(asked()).toHaveLength(2);
  });

  it('the setting turns it off, and is remembered', async () => {
    await finish();
    service.setEnabled(false);
    expect(service.offerFor(pane())).toBeNull();
    await finishTimes(8);
    expect(asked()).toHaveLength(1);
    expect(localStorage.getItem('termexo.nameSuggestions')).toBe('false');
  });
});
