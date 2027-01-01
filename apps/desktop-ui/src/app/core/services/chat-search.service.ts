import { inject, Injectable, signal } from '@angular/core';

import type { AgentSession } from '../models/agent.models';
import { invoke } from './backend-bridge';
import { ConversationLabelService } from './conversation-label.service';

export type ChatSearcher = 'claude' | 'codex';
export const CHAT_SEARCHER_NAMES: Record<ChatSearcher, string> = { claude: 'Claude', codex: 'Codex' };

const STORAGE_KEY = 'termexo.chatSearcher';

interface ConversationMatch {
  session: AgentSession;
  mentions: number;
  pieces: string[];
}

interface SearchResults {
  found: number;
  searched: number;
  matches: ConversationMatch[];
}

export interface FoundChat {
  readonly session: AgentSession;
  /** One sentence from the agent that looked, or a piece of the chat when it did not answer. */
  readonly about: string;
}

export interface ChatSearch {
  readonly query: string;
  readonly searcher: ChatSearcher;
  readonly stage: 'looking' | 'related' | 'reading' | 'done' | 'failed';
  readonly found: number;
  readonly searched: number;
  readonly chats: readonly FoundChat[];
  /** Words the agent came up with, when no chat has the ones that were typed. */
  readonly related: readonly string[];
  /** The agent did not answer, so the order is the app's own. */
  readonly unsorted: boolean;
  readonly reason: string;
}

/**
 * Finds a chat by what was said in it. This computer looks first; the agent the person picked
 * then reads short pieces of the best matches. Without its answer the matches are still shown.
 */
@Injectable({ providedIn: 'root' })
export class ChatSearchService {
  private readonly labels = inject(ConversationLabelService);
  private readonly state = signal<ChatSearch | null>(null);
  private readonly lastSearcher = signal(readSearcher());
  /** An answer to an older search must not replace a newer one. */
  private run = 0;

  readonly current = this.state.asReadonly();
  readonly preferred = this.lastSearcher.asReadonly();

  clear(): void {
    ++this.run;
    if (this.state()?.stage === 'looking') void invoke('stop_conversation_search').catch(() => undefined);
    this.state.set(null);
  }

  async start(query: string, searcher: ChatSearcher): Promise<void> {
    const run = ++this.run;
    this.remember(searcher);
    let search: ChatSearch = {
      query, searcher, stage: 'looking', found: 0, searched: 0, chats: [], related: [],
      unsorted: false, reason: '',
    };
    const show = (change: Partial<ChatSearch>): boolean => {
      if (run !== this.run) return false;
      search = { ...search, ...change };
      this.state.set(search);
      return true;
    };
    show({});
    try {
      let results = await invoke<SearchResults>('search_conversations', { request: { query } });
      if (!show({ found: results.found, searched: results.searched })) return;
      if (!results.matches.length && results.searched) {
        show({ stage: 'related' });
        const related = await invoke<string[]>('related_search_words', { searcher, query }).catch(() => []);
        if (!related.length) return void show({ stage: 'done' });
        if (!show({ stage: 'looking', related })) return;
        results = await invoke<SearchResults>('search_conversations', {
          request: { query: related.join(' '), any: true },
        });
        if (!show({ found: results.found })) return;
      }
      if (!results.matches.length) return void show({ stage: 'done' });
      show({ stage: 'reading' });
      const { chats, unsorted } = await this.rank(query, searcher, results.matches);
      show({ stage: 'done', chats, unsorted });
    } catch (error) {
      show({ stage: 'failed', reason: error instanceof Error ? error.message : String(error) });
    }
  }

  private async rank(query: string, searcher: ChatSearcher, matches: ConversationMatch[]) {
    const plain = matches.map(({ session, pieces }) => ({ session, about: pieces[0] ?? '' }));
    try {
      const ranked = await invoke<{ index: number; about: string }[]>('rank_conversations', {
        request: {
          searcher, query, now: clock(Date.now()),
          chats: matches.map(({ session, mentions, pieces }) => ({
            agent: session.agentType === 'codex' ? 'Codex' : 'Claude',
            title: this.title(session),
            lastUsed: clock(session.lastUsedAt),
            mentions, pieces,
          })),
        },
      });
      const best = ranked
        .filter(({ index }) => plain[index])
        .map(({ index, about }) => ({ ...plain[index], about: about || plain[index].about }));
      // Nothing it would pick is an answer too, but the person can judge better than nothing.
      return { chats: best.length ? best : plain, unsorted: !best.length };
    } catch (error) {
      console.warn('The matches could not be sorted.', error);
      return { chats: plain, unsorted: true };
    }
  }

  title(session: AgentSession): string {
    return this.labels.labels().get(`${session.agentType}:${session.nativeSessionId}`)?.name ?? session.title;
  }

  private remember(searcher: ChatSearcher): void {
    this.lastSearcher.set(searcher);
    try {
      localStorage.setItem(STORAGE_KEY, searcher);
    } catch {
      // The choice still holds for this window.
    }
  }
}

function readSearcher(): ChatSearcher | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'claude' || value === 'codex' ? value : null;
  } catch {
    return null;
  }
}

/** "2026-12-31 11:51" as the person's own clock shows it. */
function clock(time: number): string {
  const date = new Date(time);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ` +
    `${two(date.getHours())}:${two(date.getMinutes())}`;
}
