import { inject, Injectable, signal } from '@angular/core';

import type { AgentEvent } from '../models/agent.models';
import { conversationKey } from '../models/conversation-label';
import type { TerminalSession } from '../models/workspace.models';
import { invoke } from './backend-bridge';
import { ConversationLabelService } from './conversation-label.service';
import { runtimeMode } from './tauri-runtime';

const ENABLED_STORAGE_KEY = 'termexo.nameSuggestions';
/** Finished answers between two looks at a conversation. The backend counts the real messages. */
const ANSWERS_PER_LOOK = 4;
/** The backend waits for this many messages before it names a conversation at all. */
const FIRST_LOOK_MESSAGES = 3;
/** Two in a row mean the person does not want this conversation renamed. */
const MAX_DECLINED = 2;

interface NameSuggestion {
  checked: boolean;
  userMessages: number;
  name?: string;
}

interface OfferedName {
  key: string;
  /** What the pane was called when the offer was made; a rename since then settles it. */
  replaces: string;
  name: string;
}

/** Offers to name a pane once its conversation has a topic. It never renames one by itself. */
@Injectable({ providedIn: 'root' })
export class NameSuggestionService {
  private readonly labels = inject(ConversationLabelService);
  private readonly offers = signal<ReadonlyMap<string, OfferedName>>(new Map());
  private readonly enabledState = signal(readEnabled());
  private readonly answers = new Map<string, number>();
  private readonly asking = new Set<string>();
  /** Recent events are read again when the app starts; those answers finished long ago. */
  private readonly startedAt = Date.now();

  readonly enabled = this.enabledState.asReadonly();

  setEnabled(enabled: boolean): void {
    this.enabledState.set(enabled);
    if (!enabled) this.offers.set(new Map());
    try {
      localStorage.setItem(ENABLED_STORAGE_KEY, String(enabled));
    } catch {
      // The choice still holds for this window.
    }
  }

  /** The name on offer for the conversation this pane shows right now. */
  offerFor(terminal: TerminalSession): string | null {
    const offer = this.offers().get(terminal.id);
    return offer && offer.key === conversationKey(terminal) && offer.replaces === terminal.name
      ? offer.name
      : null;
  }

  accept(terminal: TerminalSession): void {
    const name = this.offerFor(terminal);
    this.withdraw(terminal);
    if (name) this.labels.rename(terminal, name, 'accepted');
  }

  /** Saves the offered name as the person changed it. */
  acceptEdited(terminal: TerminalSession, name: string): void {
    this.withdraw(terminal);
    this.labels.rename(terminal, name, 'user');
  }

  decline(terminal: TerminalSession): void {
    const declinedName = this.offerFor(terminal);
    this.withdraw(terminal);
    if (!declinedName) return;
    const declined = (this.labels.labelFor(terminal)?.declined ?? 0) + 1;
    this.labels.change(terminal, { declined, declinedName });
  }

  /** Looks at a conversation after an answer finishes, when enough was said since the last look. */
  async observe(terminal: TerminalSession | undefined, event: AgentEvent): Promise<void> {
    if (event.eventType !== 'task.completed' || event.createdAt < this.startedAt) return;
    if (!terminal || runtimeMode() !== 'desktop' || !this.wanted(terminal)) return;
    const key = conversationKey(terminal);
    if (!key || this.asking.has(key)) return;

    const answers = (this.answers.get(key) ?? ANSWERS_PER_LOOK - 1) + 1;
    this.answers.set(key, answers);
    if (answers < ANSWERS_PER_LOOK) return;

    this.asking.add(key);
    try {
      const label = this.labels.labelFor(terminal);
      const result = await invoke<NameSuggestion>('suggest_conversation_name', {
        request: {
          agentType: terminal.agentType,
          nativeSessionId: terminal.nativeSessionId,
          accountProfileId: terminal.accountProfileId,
          currentName: terminal.name,
          declinedName: label?.declinedName,
          checkedMessages: label?.checkedMessages ?? 0,
        },
      });
      if (!result.checked) {
        // Too early, or another pane was asking. Every message brings at least one answer, so
        // there is no point in reading the conversation again before that many have come.
        const checked = label?.checkedMessages ?? 0;
        const missing = (checked ? checked + ANSWERS_PER_LOOK : FIRST_LOOK_MESSAGES) - result.userMessages;
        this.answers.set(key, ANSWERS_PER_LOOK - Math.min(ANSWERS_PER_LOOK, Math.max(1, missing)));
        return;
      }
      this.answers.set(key, 0);
      this.labels.change(terminal, { checkedMessages: result.userMessages });
      if (result.name && this.wanted(terminal)) {
        const offer = { key, replaces: terminal.name, name: result.name };
        this.offers.update((offers) => new Map(offers).set(terminal.id, offer));
      }
    } catch (error) {
      this.answers.set(key, 0);
      console.debug('No pane name was suggested', error);
    } finally {
      this.asking.delete(key);
    }
  }

  private wanted(terminal: TerminalSession): boolean {
    if (!this.enabledState() || (terminal.agentType !== 'claude' && terminal.agentType !== 'codex')) {
      return false;
    }
    const label = this.labels.labelFor(terminal);
    return label?.nameSource !== 'user' && (label?.declined ?? 0) < MAX_DECLINED;
  }

  private withdraw(terminal: TerminalSession): void {
    this.offers.update((offers) => {
      const rest = new Map(offers);
      rest.delete(terminal.id);
      return rest;
    });
  }
}

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}
