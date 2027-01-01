import { Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';

import '../core/i18n/minimized-panes.i18n';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import type { AgentType, TerminalStatus } from '../core/models/workspace.models';
import { IconComponent } from '../shared/icon/icon';
import type { TerminalReport } from '../terminal/terminal-activity';
import { TerminalCardPreviewComponent } from '../terminal/terminal-card-preview';
import type { TerminalScreenSnapshot } from '../terminal/terminal-screen-snapshot';

export interface MinimizedPane {
  readonly key: string;
  readonly label: string;
  readonly icon: string;
  readonly tone: string;
  /** Null for a file or tool, which has nothing to report. */
  readonly terminal: { id: string; agent: AgentType; status: TerminalStatus; statusKey: string } | null;
  readonly color?: string;
}

const REFRESH_MS = 1000;
const HOVER_MS = 250;
const PREVIEW_WIDTH = 640;

/** In these the terminal is not working, so a working line still on screen is an old one. */
const RESTING: ReadonlySet<TerminalStatus> = new Set([
  'WAITING_INPUT', 'WAITING_APPROVAL', 'RATE_LIMITED', 'COMPLETED', 'FAILED', 'STOPPED', 'DISCONNECTED',
]);

/** One chip per minimized pane: its name and what it is doing. A click brings the pane back. */
@Component({
  selector: 'app-minimized-panes',
  imports: [IconComponent, TerminalCardPreviewComponent, TranslatePipe],
  template: `
    <div class="chips" role="toolbar" [attr.aria-label]="'minimized.strip' | t">
      @for (pane of rows(); track pane.key) {
        <button
          type="button"
          class="chip"
          [class.has-color]="pane.color"
          [class.working]="pane.doing"
          [style.--chip-color]="pane.color"
          [attr.data-minimized]="pane.key"
          [attr.aria-label]="'minimized.restore' | t: { name: pane.label }"
          (click)="bringBack(pane.key)"
          (pointerenter)="peek($event, pane)"
          (pointerleave)="unpeek()"
          (focus)="unpeek()"
        >
          <span class="mark" [attr.data-tone]="pane.tone">
            <app-icon [name]="pane.icon" [size]="12" />
            @if (pane.tone !== 'neutral') { <i></i> }
          </span>
          <strong>{{ pane.label }}</strong>
          @if (pane.doing) {
            <span class="doing">{{ pane.doing }}</span>
            @if (pane.details) { <span class="details">{{ pane.details }}</span> }
          } @else if (pane.finished) {
            <span class="details">{{ pane.finished }}</span>
          } @else if (pane.terminal) {
            <span class="details" [attr.data-tone]="pane.tone">{{ pane.terminal.statusKey | t }}</span>
          }
        </button>
      }
    </div>
    @if (peeked(); as open) {
      <div class="mini-window" [style.left.px]="open.left" [style.top.px]="open.top" [style.width.px]="open.width">
        <app-terminal-card-preview
          [page]="{
            id: open.pane.key, title: open.pane.label, agent: open.agent, index: 0, activeIndex: 0,
            screen: open.screen, loading: false
          }"
          [captureOrigin]="nothing"
        />
      </div>
    }
  `,
  styles: `
    :host { display: block; flex: none; min-width: 0; }
    .chips {
      display: flex;
      gap: 6px;
      padding: 4px 6px;
      overflow-x: auto;
      scrollbar-width: none;
      border-bottom: 1px solid var(--border);
      background: var(--surface-1);
    }
    .chip {
      display: flex;
      flex: 0 1 auto;
      align-items: center;
      gap: 7px;
      min-width: 132px;
      max-width: 520px;
      height: 26px;
      padding: 0 10px;
      overflow: hidden;
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      background: var(--surface-raised);
      color: var(--text);
      font-size: var(--ui-text-12);
      white-space: nowrap;
      cursor: pointer;
    }
    .chip.has-color {
      border-color: color-mix(in srgb, var(--chip-color) 62%, transparent);
      background: color-mix(in srgb, var(--chip-color) 16%, var(--surface-raised));
    }
    .chip:hover { border-color: var(--text-muted); }
    .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .mark { position: relative; display: inline-flex; flex: none; color: var(--text-secondary); }
    .mark i {
      position: absolute;
      right: -3px;
      bottom: -2px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent);
    }
    .mark[data-tone='attention'] i, .mark[data-tone='warning'] i { background: var(--warning); }
    .mark[data-tone='danger'] i { background: var(--danger); }
    .mark[data-tone='success'] i { background: var(--color-success); }
    strong { flex: 0 1 auto; min-width: 48px; overflow: hidden; font-weight: 620; text-overflow: ellipsis; }
    .doing, .details { font-family: var(--font-code); font-size: var(--ui-text-11); }
    .doing { flex: 0 2 auto; min-width: 0; overflow: hidden; color: #e28a68; text-overflow: ellipsis; }
    .details { flex: 0 1 auto; min-width: 0; overflow: hidden; color: var(--text-secondary); text-overflow: ellipsis; }
    .details[data-tone='attention'], .details[data-tone='warning'] { color: var(--warning); }
    .details[data-tone='danger'] { color: var(--danger); }
    .mini-window {
      position: fixed;
      z-index: var(--z-popover);
      height: 300px;
      pointer-events: none;
      --peek-font-size: 11px;
    }
  `,
})
export class MinimizedPanesComponent {
  readonly panes = input.required<readonly MinimizedPane[]>();
  readonly report = input.required<(terminalId: string) => TerminalReport | null>();
  readonly screen = input.required<(terminalId: string) => TerminalScreenSnapshot | null>();
  readonly restored = output<string>();

  protected readonly nothing = () => null;
  private readonly tick = signal(0);
  private readonly hovered = signal<{ key: string; left: number; top: number; width: number } | null>(null);
  private hoverTimer?: ReturnType<typeof setTimeout>;

  protected readonly rows = computed(() => {
    this.tick();
    const report = this.report();
    return this.panes().map((pane) => {
      const seen = pane.terminal ? report(pane.terminal.id) : null;
      const activity = pane.terminal && !RESTING.has(pane.terminal.status) ? seen?.activity : null;
      return {
        ...pane,
        doing: activity?.doing ?? '',
        details: activity?.details.join(' · ') ?? '',
        // What needs the person says so; how long the last turn took matters only when all is well.
        finished: pane.terminal && ['IDLE', 'COMPLETED'].includes(pane.terminal.status)
          ? (seen?.finished ?? '')
          : '',
      };
    });
  });

  protected readonly peeked = computed(() => {
    const hovered = this.hovered();
    const pane = hovered && this.panes().find((item) => item.key === hovered.key);
    if (!hovered || !pane?.terminal) return null;
    this.tick();
    return { ...hovered, pane, agent: pane.terminal.agent, screen: this.screen()(pane.terminal.id) };
  });

  constructor() {
    effect((onCleanup) => {
      if (!this.panes().length) return;
      const timer = setInterval(() => {
        if (!document.hidden) this.tick.update((value) => value + 1);
      }, REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.hoverTimer));
  }

  protected bringBack(key: string): void {
    this.unpeek();
    this.restored.emit(key);
  }

  protected peek(event: PointerEvent, pane: MinimizedPane): void {
    if (event.pointerType === 'touch' || !pane.terminal) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const width = Math.min(PREVIEW_WIDTH, window.innerWidth - 24);
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(
      () => this.hovered.set({
        key: pane.key,
        left: Math.max(12, Math.min(box.left, window.innerWidth - width - 12)),
        top: box.bottom + 6,
        width,
      }),
      HOVER_MS,
    );
  }

  protected unpeek(): void {
    clearTimeout(this.hoverTimer);
    this.hovered.set(null);
  }
}
