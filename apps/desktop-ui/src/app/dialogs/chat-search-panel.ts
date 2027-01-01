import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import '../core/i18n/chat-search.i18n';
import { I18nService } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import type { AgentSession } from '../core/models/agent.models';
import { AGENT_ICONS } from '../core/models/workspace.models';
import {
  CHAT_SEARCHER_NAMES,
  type ChatSearcher,
  ChatSearchService,
} from '../core/services/chat-search.service';
import { IconComponent } from '../shared/icon/icon';

/**
 * Asks whether to look inside the chats for what is in the search box, and with which agent.
 * Then shows one match at a time to say yes to.
 */
@Component({
  selector: 'app-chat-search-panel',
  imports: [IconComponent, TranslatePipe],
  template: `
    @if (search(); as current) {
      <section class="card" data-testid="chat-search" aria-live="polite">
        @if (running()) {
          <div class="line">
            <span class="loading loading-spinner loading-xs" aria-hidden="true"></span>
            <span class="grow">
              @switch (current.stage) {
                @case ('related') { {{ 'chatSearch.related' | t: { agent: agent() } }} }
                @case ('reading') { {{ 'chatSearch.reading' | t: { count: current.found, agent: agent() } }} }
                @default { {{ 'chatSearch.looking' | t: { query: current.related.join(', ') || current.query } }} }
              }
            </span>
            <button type="button" (click)="stop()">{{ 'chatSearch.stop' | t }}</button>
          </div>
        } @else if (chat(); as found) {
          @let open = openElsewhere()(found.session);
          <header>
            <span class="rank">
              {{ index() === 0 ? ('chatSearch.best' | t) : ('chatSearch.position' | t: { number: index() + 1, total: current.chats.length }) }}
            </span>
            <span class="source">
              <app-icon [name]="icon(found.session)" [size]="12" />
              {{ found.session.agentType === 'codex' ? 'Codex' : 'Claude' }} · {{ when(found.session) }}
            </span>
            <button type="button" class="close" [attr.aria-label]="'common.close' | t" (click)="stop()">
              <app-icon name="x" [size]="12" />
            </button>
          </header>
          <strong class="title">{{ title(found.session) }}</strong>
          @if (found.about) { <p>{{ found.about }}</p> }
          @if (current.related.length) {
            <small>{{ 'chatSearch.tried' | t: { query: current.query, words: current.related.join(', ') } }}</small>
          }
          @if (current.unsorted) { <small>{{ 'chatSearch.unsorted' | t: { agent: agent() } }}</small> }
          <div class="line">
            <span class="grow">{{ (open ? 'chatSearch.goTo' : 'chatSearch.open') | t }}</span>
            <button type="button" class="primary" data-testid="chat-search-yes" [disabled]="busy()" (click)="opened.emit(found.session)">
              {{ 'chatSearch.yes' | t }}
            </button>
            @if (index() > 0) {
              <button type="button" (click)="index.set(index() - 1)">{{ 'chatSearch.previous' | t }}</button>
            }
            @if (index() + 1 < current.chats.length) {
              <button type="button" data-testid="chat-search-next" (click)="index.set(index() + 1)">{{ 'chatSearch.next' | t }}</button>
            }
            <button type="button" data-testid="chat-search-no" (click)="stop()">{{ 'chatSearch.no' | t }}</button>
          </div>
        } @else {
          <div class="line">
            <span class="grow" role="alert">
              {{ current.stage === 'failed'
                ? ('chatSearch.failed' | t: { reason: current.reason })
                : ('chatSearch.nothing' | t: { count: current.searched, query: current.query }) }}
            </span>
            @if (current.stage === 'failed') {
              <button type="button" (click)="start(current.searcher)">{{ 'chatSearch.again' | t }}</button>
            }
            <button type="button" (click)="stop()">{{ 'common.close' | t }}</button>
          </div>
        }
      </section>
    } @else if (wanted() && searchers().length) {
      @if (asking()) {
        <section class="card" data-testid="chat-search-offer">
          <div class="line">
            <span class="grow">
              <b>{{ (nameMatches() ? 'chatSearch.offer' : 'chatSearch.none') | t: { query: wanted() } }}</b>
              <small>{{ 'chatSearch.sends' | t }}</small>
            </span>
            @for (searcher of searchers(); track searcher) {
              <button
                type="button"
                [class.primary]="searcher === (preferred() ?? searchers()[0])"
                [attr.data-searcher]="searcher"
                (click)="start(searcher)"
              >
                <app-icon [name]="icons[searcher]" [size]="13" /> {{ names[searcher] }}
              </button>
            }
            <button type="button" data-testid="chat-search-no" (click)="refuse()">{{ 'chatSearch.no' | t }}</button>
          </div>
        </section>
      } @else {
        <button type="button" class="small" data-testid="chat-search-open" (click)="askedFor.set(wanted())">
          <app-icon name="search" [size]="12" /> {{ 'chatSearch.button' | t }}
        </button>
      }
    }
  `,
  styles: `
    :host { display: block; flex: none; }
    :host:empty { display: none; }
    .card {
      display: grid;
      gap: 8px;
      margin: 0 0 10px;
      padding: 12px 14px;
      border: 1px solid var(--border-strong);
      border-radius: 10px;
      background: var(--surface-raised);
      color: var(--text);
      font-size: var(--ui-text-13);
    }
    header, .line, .source { display: flex; align-items: center; gap: 8px; }
    .line { flex-wrap: wrap; }
    .grow { flex: 1 1 220px; min-width: 0; }
    .grow b { font-weight: 620; }
    small { display: block; margin-top: 3px; color: var(--text-muted); font-size: var(--ui-text-11); line-height: 1.45; }
    .rank { color: var(--accent); font-size: var(--ui-text-12); font-weight: 650; }
    .source { flex: 1; min-width: 0; color: var(--text-secondary); font-size: var(--ui-text-12); }
    .title { font-size: var(--ui-text-15); font-weight: 650; overflow-wrap: anywhere; }
    p { margin: 0; color: var(--text-secondary); line-height: 1.5; overflow-wrap: anywhere; }
    button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 13px;
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      background: var(--surface-2);
      color: var(--text);
      font-size: var(--ui-text-12);
      cursor: pointer;
    }
    button:hover:not(:disabled) { border-color: var(--text-muted); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    button:disabled { cursor: default; opacity: 0.55; }
    button.primary { border-color: transparent; background: var(--accent); color: var(--accent-contrast); font-weight: 620; }
    button.close { padding: 4px; border-color: transparent; background: none; color: var(--text-muted); }
    button.small { margin: 0 0 8px; padding: 4px 10px; }
  `,
})
export class ChatSearchPanelComponent {
  private readonly service = inject(ChatSearchService);
  private readonly i18n = inject(I18nService);

  /** What is in the search box. */
  readonly query = input('');
  /** How many chats that search found by name. */
  readonly nameMatches = input(0);
  readonly searchers = input<ChatSearcher[]>([]);
  readonly busy = input(false);
  /** Whether a chat is in a pane right now. Opening it again would mix up its history. */
  readonly openElsewhere = input<(session: AgentSession) => boolean>(() => false);
  readonly opened = output<AgentSession>();

  protected readonly names = CHAT_SEARCHER_NAMES;
  protected readonly icons = AGENT_ICONS;
  protected readonly preferred = this.service.preferred;
  protected readonly index = signal(0);
  protected readonly askedFor = signal('');
  private readonly refusedFor = signal('');

  protected readonly wanted = computed(() => this.query().trim());
  protected readonly search = this.service.current;
  protected readonly running = computed(() =>
    ['looking', 'related', 'reading'].includes(this.search()?.stage ?? ''),
  );
  protected readonly chat = computed(() => this.search()?.chats[this.index()]);
  protected readonly agent = computed(() => this.names[this.search()?.searcher ?? 'claude']);
  /** Without a name that matches it asks by itself; otherwise only when the button was pressed. */
  protected readonly asking = computed(
    () => this.askedFor() === this.wanted() || (!this.nameMatches() && this.refusedFor() !== this.wanted()),
  );

  constructor() {
    // A result belongs to the words it was asked for.
    effect(() => {
      const wanted = this.wanted();
      untracked(() => {
        const search = this.search();
        if (!search || search.query === wanted) return;
        this.service.clear();
        this.index.set(0);
      });
    });
  }

  protected start(searcher: ChatSearcher): void {
    this.index.set(0);
    this.refusedFor.set('');
    void this.service.start(this.wanted(), searcher);
  }

  /** Ends the search or puts its answer away. The words stay, with the button to ask again. */
  stop(): void {
    this.service.clear();
    this.index.set(0);
    this.refuse();
  }

  protected refuse(): void {
    this.askedFor.set('');
    this.refusedFor.set(this.wanted());
  }

  protected title(session: AgentSession): string {
    return this.service.title(session);
  }

  protected icon(session: AgentSession): string {
    return AGENT_ICONS[session.agentType];
  }

  protected when(session: AgentSession): string {
    const date = new Date(session.lastUsedAt);
    const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const midnight = new Date().setHours(0, 0, 0, 0);
    const yesterday = new Date(midnight).setDate(new Date(midnight).getDate() - 1);
    if (session.lastUsedAt >= midnight) return this.i18n.t('chatSearch.today', { time });
    if (session.lastUsedAt >= yesterday) return this.i18n.t('chatSearch.yesterday', { time });
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }
}
