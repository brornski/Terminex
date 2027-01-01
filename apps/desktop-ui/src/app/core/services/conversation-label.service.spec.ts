import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConversationLabel } from '../models/conversation-label';
import type { TerminalSession } from '../models/workspace.models';
import { AppStateService } from './app-state.service';
import { ConversationLabelService } from './conversation-label.service';

const native = vi.hoisted(() => ({ handlers: new Map<string, (event: unknown) => void>() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, handler: (event: unknown) => void) => {
    native.handlers.set(name, handler);
    return () => native.handlers.delete(name);
  }),
}));

const label = (id: string, more: Partial<ConversationLabel> = {}): ConversationLabel => ({
  agentType: 'claude', nativeSessionId: id, checkedMessages: 0, declined: 0, updatedAt: 1, ...more,
});
const pane = (id: string, more: Partial<TerminalSession> = {}): TerminalSession => ({
  id, name: 'Cynthia', agentType: 'claude', shell: 'pwsh', model: '', branch: '',
  workingDirectory: '/', status: 'RUNNING', ...more,
});

describe('ConversationLabelService', () => {
  const runtime = globalThis as unknown as Record<string, unknown>;
  const terminals = signal<TerminalSession[]>([]);
  let stored: ConversationLabel[];
  let service: ConversationLabelService;

  const renameTerminal = vi.fn((id: string, name: string) =>
    terminals.update((items) => items.map((item) => (item.id === id ? { ...item, name } : item))),
  );
  const find = (id: string) => terminals().find((item) => item.id === id)!;
  const reconcile = () => service.reconcile(terminals());
  const saved = () =>
    vi.mocked(invoke).mock.calls.filter(([command]) => command === 'save_conversation_label')
      .map(([, args]) => (args as { label: ConversationLabel }).label);

  beforeEach(() => {
    runtime['__TAURI_INTERNALS__'] = {};
    stored = [];
    renameTerminal.mockClear();
    vi.mocked(invoke).mockReset().mockImplementation(async (command, args) =>
      command === 'list_conversation_labels'
        ? stored
        : { ...(args as { label: ConversationLabel }).label, updatedAt: 99 },
    );
    TestBed.configureTestingModule({
      providers: [{ provide: AppStateService, useValue: { renameTerminal } }],
    });
    service = TestBed.inject(ConversationLabelService);
  });

  afterEach(() => {
    delete runtime['__TAURI_INTERNALS__'];
    native.handlers.clear();
  });

  it('returns the saved name when a conversation is reopened in another pane', async () => {
    stored = [label('a', { name: 'Azure setup', nameSource: 'user', color: '#a78bfa' })];
    await service.initialize();
    terminals.set([pane('new-pane', { nativeSessionId: 'a', name: 'Claude Code 3' })]);
    reconcile();
    expect(find('new-pane').name).toBe('Azure setup');
    expect(service.labelFor(find('new-pane'))?.color).toBe('#a78bfa');
  });

  it('keeps a name and color set before the conversation id is known', async () => {
    await service.initialize();
    terminals.set([pane('p')]);
    service.rename(find('p'), 'Tax plan', 'user');
    service.setColor(find('p'), '#5b9cf5');
    expect(find('p').name).toBe('Tax plan');
    expect(service.labelFor(find('p'))?.color).toBe('#5b9cf5');
    expect(saved()).toEqual([]);

    terminals.update(([item]) => [{ ...item, nativeSessionId: 'late' }]);
    reconcile();
    await vi.waitFor(() => expect(saved().at(-1)).toMatchObject({
      nativeSessionId: 'late', name: 'Tax plan', nameSource: 'user', color: '#5b9cf5',
    }));
    expect(service.labelFor(find('p'))).toMatchObject({ name: 'Tax plan', color: '#5b9cf5' });
  });

  it('switches label when the conversation in a pane changes', async () => {
    stored = [
      label('a', { name: 'Azure setup', color: '#a78bfa' }),
      label('b', { name: 'Tax plan', color: '#5b9cf5' }),
    ];
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    reconcile();
    terminals.update(([item]) => [{ ...item, nativeSessionId: 'b' }]);
    reconcile();
    expect(find('p').name).toBe('Tax plan');
    expect(service.labelFor(find('p'))?.color).toBe('#5b9cf5');

    // A cleared conversation starts over: neither the old name nor the old color belongs to it.
    terminals.update(([item]) => [{ ...item, nativeSessionId: 'fresh' }]);
    reconcile();
    expect(find('p').name).toBe('Claude Code');
    expect(service.labelFor(find('p'))).toBeUndefined();
  });

  it('falls back to the pane name without a label', async () => {
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    reconcile();
    expect(find('p').name).toBe('Cynthia');
    expect(renameTerminal).not.toHaveBeenCalled();
  });

  it('leaves a name alone when only the color was chosen', async () => {
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    service.setColor(find('p'), '#a78bfa');
    reconcile();
    expect(find('p').name).toBe('Cynthia');
    service.setColor(find('p'), null);
    expect(service.labelFor(find('p'))?.color).toBeUndefined();
  });

  it('ignores a blank name and trims a long one', async () => {
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    service.rename(find('p'), '  \n ', 'user');
    expect(find('p').name).toBe('Cynthia');
    service.rename(find('p'), ` Azure\n ${'🦷'.repeat(80)}`, 'user');
    expect([...find('p').name]).toHaveLength(60);
    expect(find('p').name.startsWith('Azure 🦷')).toBe(true);
  });

  it('shows a change made in another window', async () => {
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    native.handlers.get('conversation-label-changed')?.({
      payload: label('a', { name: 'From a popped-out pane', updatedAt: 50 }),
    });
    reconcile();
    expect(find('p').name).toBe('From a popped-out pane');
  });

  it('does not undo a change when the echo of an earlier one arrives late', async () => {
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    service.setColor(find('p'), '#a78bfa');
    const first = service.labelFor(find('p'))!;
    service.setColor(find('p'), '#5b9cf5');
    native.handlers.get('conversation-label-changed')?.({ payload: first });
    expect(service.labelFor(find('p'))?.color).toBe('#5b9cf5');
  });

  it('remembers the color of a plain shell pane', async () => {
    stored = [{ ...label('shell-pane', { color: '#5ec98a' }), agentType: 'shell' }];
    await service.initialize();
    terminals.set([pane('shell-pane', { agentType: 'shell' })]);
    expect(service.labelFor(find('shell-pane'))?.color).toBe('#5ec98a');
  });

  it('a pane.named event renames that conversation, once', async () => {
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' }), pane('q', { nativeSessionId: 'b' })]);
    const named = (name: unknown, createdAt: number, agentType: 'claude' | 'codex' = 'claude') => ({
      eventKey: String(createdAt), agentType, terminalId: 'p', eventType: 'pane.named',
      detail: { name }, createdAt,
    });
    expect(service.applyAgentName(find('p'), named('Azure setup', Date.now()))).toBe(true);
    expect(find('p').name).toBe('Azure setup');
    expect(find('q').name).toBe('Cynthia');
    expect(service.labelFor(find('p'))?.nameSource).toBe('agent');

    // A color picked while the event was on its way must not swallow the name.
    service.setColor(find('p'), '#a78bfa');
    service.applyAgentName(find('p'), named('Tax plan', service.labelFor(find('p'))!.updatedAt - 1));
    expect(find('p').name).toBe('Tax plan');

    // The app reads recent events again when it starts, when the pane may hold something else.
    service.applyAgentName(find('p'), named('From yesterday', Date.now() - 86_400_000));
    service.applyAgentName(find('p'), named(42, Date.now() + 1000));
    service.applyAgentName(find('p'), named('Wrong agent', Date.now() + 1000, 'codex'));
    expect(find('p').name).toBe('Tax plan');
    expect(service.applyAgentName(find('p'), { ...named('x', 1), eventType: 'task.completed' })).toBe(false);
  });

  it('keeps name and color when a restart under another account starts a new conversation', async () => {
    stored = [label('a', { name: 'Azure setup', nameSource: 'user', color: '#a78bfa', checkedMessages: 9 })];
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    reconcile();
    terminals.update(([item]) => [{ ...item, nativeSessionId: undefined }]);
    reconcile();
    expect(service.labelFor(find('p'))?.color).toBe('#a78bfa');
    terminals.update(([item]) => [{ ...item, nativeSessionId: 'moved' }]);
    reconcile();
    expect(find('p').name).toBe('Azure setup');
    expect(service.labels().get('claude:moved')).toMatchObject({
      name: 'Azure setup', nameSource: 'user', color: '#a78bfa', checkedMessages: 0,
    });
  });

  it('a pane that goes on with an already named conversation takes over that name', async () => {
    stored = [label('a', { name: 'Azure setup', color: '#a78bfa' }), label('b', { name: 'Tax plan' })];
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    reconcile();
    terminals.update(([item]) => [{ ...item, nativeSessionId: undefined }]);
    reconcile();
    terminals.update(([item]) => [{ ...item, nativeSessionId: 'b' }]);
    reconcile();
    expect(find('p').name).toBe('Tax plan');
    expect(service.labels().get('claude:b')?.color).toBeUndefined();
  });

  it('a fork keeps the name and color, a cleared conversation does not', async () => {
    stored = [label('a', { name: 'Azure setup', color: '#a78bfa' })];
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    reconcile();
    const started = (source: string, nativeSessionId: string) => service.followFork(find('p'), {
      eventKey: source, agentType: 'claude', terminalId: 'p', eventType: 'session.ready',
      nativeSessionId, detail: { source }, createdAt: Date.now(),
    });
    started('clear', 'cleared');
    started('fork', 'forked');
    expect(service.labels().get('claude:cleared')).toBeUndefined();
    expect(service.labels().get('claude:forked')).toMatchObject({ name: 'Azure setup', color: '#a78bfa' });
  });

  it('changes nothing on a page that cannot read the labels', () => {
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    service.rename(find('p'), 'Azure setup', 'user');
    terminals.update(([item]) => [{ ...item, name: 'Renamed elsewhere' }]);
    delete runtime['__TAURI_INTERNALS__'];
    renameTerminal.mockClear();
    reconcile();
    expect(service.applyAgentName(find('p'), {
      eventKey: 'n', agentType: 'claude', terminalId: 'p', eventType: 'pane.named',
      detail: { name: 'x' }, createdAt: Date.now() + 1000,
    })).toBe(true);
    expect(renameTerminal).not.toHaveBeenCalled();
  });

  it('keeps working when labels cannot be read or saved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(invoke).mockRejectedValue(new Error('no database'));
    await service.initialize();
    terminals.set([pane('p', { nativeSessionId: 'a' })]);
    service.rename(find('p'), 'Tax plan', 'user');
    expect(find('p').name).toBe('Tax plan');
  });
});
