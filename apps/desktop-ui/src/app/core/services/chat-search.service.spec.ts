import { TestBed } from '@angular/core/testing';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentSession } from '../models/agent.models';
import { ChatSearchService } from './chat-search.service';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => undefined),
  emit: vi.fn(async () => undefined),
}));

const match = (id: string, piece: string) => ({
  session: { id: 'claude:' + id, agentType: 'claude', nativeSessionId: id, title: 'Chat ' + id, lastUsedAt: 0 } as AgentSession,
  mentions: 3,
  pieces: [piece],
});

describe('ChatSearchService', () => {
  const runtime = globalThis as unknown as Record<string, unknown>;
  type Args = Record<string, unknown>;
  let answers: Record<string, (args: Args) => unknown>;
  const calls = (command: string) =>
    vi.mocked(invoke).mock.calls.filter(([name]) => name === command).map(([, args]) => args as Args);

  beforeEach(() => {
    localStorage.clear();
    runtime['__TAURI_INTERNALS__'] = {};
    answers = {
      search_conversations: () => ({ found: 14, searched: 173, matches: [match('a', 'piece a'), match('b', 'piece b')] }),
      rank_conversations: () => [{ index: 1, about: 'You fixed the digits.' }, { index: 0, about: '' }],
      related_search_words: () => [],
    };
    vi.mocked(invoke).mockReset().mockImplementation(async (command, args) =>
      answers[command]?.(args as Args) ?? []);
  });
  afterEach(() => {
    delete runtime['__TAURI_INTERNALS__'];
    localStorage.clear();
  });

  it('looks on this computer, then lets the picked agent put the matches in order', async () => {
    const service = TestBed.inject(ChatSearchService);
    const stages: (string | undefined)[] = [];
    const rank = answers['rank_conversations'];
    answers['rank_conversations'] = (args) => {
      stages.push(service.current()?.stage);
      return rank(args);
    };
    await service.start('handy', 'codex');

    expect(stages).toEqual(['reading']);
    const search = service.current()!;
    expect(search).toMatchObject({ stage: 'done', found: 14, searched: 173, unsorted: false });
    expect(search.chats.map((chat) => [chat.session.nativeSessionId, chat.about])).toEqual([
      ['b', 'You fixed the digits.'], ['a', 'piece a'],
    ]);
    const { request } = calls('rank_conversations')[0] as { request: { searcher: string; chats: { title: string }[] } };
    expect(request.searcher).toBe('codex');
    expect(request.chats.map((chat) => chat.title)).toEqual(['Chat a', 'Chat b']);
    expect(service.preferred()).toBe('codex');
    expect(localStorage.getItem('termexo.chatSearcher')).toBe('codex');
  });

  it('still shows the matches when the agent does not answer or picks none', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const service = TestBed.inject(ChatSearchService);
    answers['rank_conversations'] = () => { throw new Error('limit reached'); };
    await service.start('handy', 'claude');
    expect(service.current()).toMatchObject({ stage: 'done', unsorted: true });
    expect(service.current()!.chats.map((chat) => chat.about)).toEqual(['piece a', 'piece b']);

    answers['rank_conversations'] = () => [];
    await service.start('handy', 'claude');
    expect(service.current()).toMatchObject({ stage: 'done', unsorted: true });
    expect(service.current()!.chats).toHaveLength(2);
  });

  it('asks for other words only when no chat has these', async () => {
    const service = TestBed.inject(ChatSearchService);
    const found = answers['search_conversations'];
    answers['search_conversations'] = (args) =>
      (args['request'] as { any?: boolean }).any ? found(args) : { found: 0, searched: 173, matches: [] };
    answers['related_search_words'] = () => ['dictation', 'whisper'];
    await service.start('handee', 'claude');
    expect(calls('search_conversations').map((args) => args['request'])).toEqual([
      { query: 'handee' }, { query: 'dictation whisper', any: true },
    ]);
    expect(service.current()).toMatchObject({ stage: 'done', related: ['dictation', 'whisper'] });
    expect(service.current()!.chats).toHaveLength(2);
  });

  it('says so when nothing is found or the search fails', async () => {
    const service = TestBed.inject(ChatSearchService);
    answers['search_conversations'] = () => ({ found: 0, searched: 173, matches: [] });
    await service.start('zebra', 'claude');
    expect(service.current()).toMatchObject({ stage: 'done', chats: [], searched: 173 });
    expect(calls('rank_conversations')).toHaveLength(0);

    answers['search_conversations'] = () => { throw new Error('no access'); };
    await service.start('zebra', 'claude');
    expect(service.current()).toMatchObject({ stage: 'failed', reason: 'no access' });
  });

  it('drops the answer to a search that was stopped', async () => {
    const service = TestBed.inject(ChatSearchService);
    let release = (_: unknown) => {};
    answers['rank_conversations'] = () => new Promise((resolve) => (release = resolve));
    const running = service.start('handy', 'claude');
    await vi.waitFor(() => expect(service.current()?.stage).toBe('reading'));
    service.clear();
    release([{ index: 0, about: 'late' }]);
    await running;
    expect(service.current()).toBeNull();
  });
});
