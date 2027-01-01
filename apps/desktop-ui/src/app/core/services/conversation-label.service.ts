import { inject, Injectable, signal, untracked } from '@angular/core';

import type { AgentEvent } from '../models/agent.models';
import {
  cleanConversationName,
  conversationKey,
  type ConversationLabel,
  type ConversationNameSource,
} from '../models/conversation-label';
import { AGENT_LABELS, type TerminalSession } from '../models/workspace.models';
import { AppStateService } from './app-state.service';
import { invoke, listen } from './backend-bridge';
import { runtimeMode } from './tauri-runtime';

const CHANGED_EVENT = 'conversation-label-changed';
/** Sent by the app's own `name-pane` command, which agents run when asked to name a pane. */
const PANE_NAMED_EVENT = 'pane.named';

type LabelChange = Partial<Omit<ConversationLabel, 'agentType' | 'nativeSessionId' | 'updatedAt'>>;

/**
 * Names and colors that belong to a conversation rather than to the pane showing it.
 *
 * The name is also written to the pane, because notices, search and the restored layout all read
 * it there. The label stays the record: whichever pane opens the conversation takes its name.
 */
@Injectable({ providedIn: 'root' })
export class ConversationLabelService {
  private readonly state = inject(AppStateService);
  private readonly items = signal<ReadonlyMap<string, ConversationLabel>>(new Map());
  /** Changes made before the agent reported which conversation the pane holds. */
  private readonly pending = signal<ReadonlyMap<string, LabelChange>>(new Map());
  private readonly shown = new Map<string, string>();
  private started?: Promise<void>;
  /** Recent events are read again when the app starts. Those names were applied back then, and the
   * pane may hold another conversation by now. */
  private readonly startedAt = Date.now();

  readonly labels = this.items.asReadonly();

  initialize(): Promise<void> {
    return (this.started ??= this.load());
  }

  labelFor(terminal: TerminalSession): ConversationLabel | undefined {
    const key = conversationKey(terminal);
    const saved = key ? this.items().get(key) : undefined;
    const waiting = this.pending().get(terminal.id);
    return waiting ? { ...blank(terminal), ...saved, ...waiting } : saved;
  }

  rename(terminal: TerminalSession, value: string, nameSource: ConversationNameSource): void {
    const name = cleanConversationName(value);
    if (!name) return;
    this.state.renameTerminal(terminal.id, name);
    this.change(terminal, { name, nameSource, declined: 0, declinedName: undefined });
  }

  /**
   * Applies a name the agent gave its own conversation, and says whether the event was one.
   *
   * It carries no status, so it is taken here before anything that follows the pane's state.
   */
  applyAgentName(terminal: TerminalSession | undefined, event: AgentEvent): boolean {
    if (event.eventType !== PANE_NAMED_EVENT) return false;
    const name = event.detail?.['name'];
    if (
      runtimeMode() === 'desktop' && event.createdAt >= this.startedAt &&
      terminal?.agentType === event.agentType && typeof name === 'string'
    ) {
      this.rename(terminal, name, 'agent');
    }
    return true;
  }

  /** A fork goes on with the same conversation under a new id, so its name and color go along. */
  followFork(terminal: TerminalSession | undefined, event: AgentEvent): void {
    if (!terminal || event.eventType !== 'session.ready' || event.detail?.['source'] !== 'fork') return;
    if (!event.nativeSessionId || event.createdAt < this.startedAt) return;
    const fork = { ...terminal, nativeSessionId: event.nativeSessionId };
    const label = this.labelFor(terminal);
    if (label && !this.labelFor(fork)) this.change(fork, carried(label));
  }

  setColor(terminal: TerminalSession, color: string | null): void {
    this.change(terminal, { color: color ?? undefined });
  }

  change(terminal: TerminalSession, change: LabelChange): void {
    const key = conversationKey(terminal);
    if (!key) {
      this.pending.update((items) =>
        new Map(items).set(terminal.id, { ...items.get(terminal.id), ...change }),
      );
      return;
    }
    const current = untracked(this.items).get(key);
    const label: ConversationLabel = {
      ...blank(terminal),
      ...current,
      ...change,
      // Strictly newer, so the echo of an earlier save never undoes this change.
      updatedAt: Math.max(Date.now(), (current?.updatedAt ?? 0) + 1),
    };
    this.items.update((items) => new Map(items).set(key, label));
    void this.save(label);
  }

  /**
   * Gives every pane the name of the conversation it now holds.
   *
   * Only where the labels are: a page that cannot read them would put back what it last saw, and
   * the desktop would correct it again without end.
   */
  reconcile(terminals: readonly TerminalSession[]): void {
    if (runtimeMode() !== 'desktop') return;
    const open = new Set(terminals.map((terminal) => terminal.id));
    for (const id of this.shown.keys()) if (!open.has(id)) this.shown.delete(id);

    for (const terminal of terminals) {
      const key = conversationKey(terminal);
      if (!key) {
        // Restarted under another account or provider: the work goes on in a new conversation, so
        // its name and color wait here for the new id.
        const before = this.items().get(this.shown.get(terminal.id) ?? '');
        this.shown.delete(terminal.id);
        if (before && !this.pending().has(terminal.id)) {
          this.pending.update((items) => new Map(items).set(terminal.id, carried(before)));
        }
        continue;
      }
      const waiting = this.pending().get(terminal.id);
      if (waiting) {
        this.pending.update((items) => {
          const rest = new Map(items);
          rest.delete(terminal.id);
          return rest;
        });
        if (!this.items().has(key)) this.change(terminal, waiting);
      }
      const previous = this.shown.get(terminal.id);
      this.shown.set(terminal.id, key);
      const name = this.items().get(key)?.name;
      if (name) {
        if (name !== terminal.name) this.state.renameTerminal(terminal.id, name);
      } else if (
        previous && previous !== key && this.items().get(previous)?.name === terminal.name
      ) {
        // The pane moved on to a conversation nobody has named; the old name is not about it.
        this.state.renameTerminal(terminal.id, AGENT_LABELS[terminal.agentType]);
      }
    }
  }

  private async load(): Promise<void> {
    if (runtimeMode() !== 'desktop') return;
    try {
      await listen<ConversationLabel>(CHANGED_EVENT, ({ payload }) => this.adopt([payload]));
      this.adopt(await invoke<ConversationLabel[]>('list_conversation_labels'));
    } catch (error) {
      console.warn('Conversation names could not be read', error);
    }
  }

  private adopt(incoming: readonly ConversationLabel[]): void {
    this.items.update((items) => {
      const next = new Map(items);
      for (const label of incoming) {
        const key = `${label.agentType}:${label.nativeSessionId}`;
        if (label.updatedAt >= (next.get(key)?.updatedAt ?? 0)) next.set(key, label);
      }
      return next;
    });
  }

  private async save(label: ConversationLabel): Promise<void> {
    if (runtimeMode() !== 'desktop') return;
    try {
      await invoke('save_conversation_label', { label });
    } catch (error) {
      console.warn('A conversation name could not be saved', error);
    }
  }
}

/** What stays with a pane whose work moves to another conversation. */
function carried({ name, nameSource, color }: ConversationLabel): LabelChange {
  return { name, nameSource, color };
}

function blank(terminal: TerminalSession): ConversationLabel {
  return {
    agentType: terminal.agentType,
    nativeSessionId: conversationId(terminal),
    checkedMessages: 0,
    declined: 0,
    updatedAt: 0,
  };
}

function conversationId(terminal: TerminalSession): string {
  return conversationKey(terminal)?.slice(terminal.agentType.length + 1) ?? '';
}
