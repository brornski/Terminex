import {
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import type { MailSessionReady, RemoteConnectionState } from '../core/models/remote-access.models';
import { RemoteBridgeClient } from '../core/services/remote-bridge-client';
import { trackVisualViewport } from '../core/services/visual-viewport';
import { IconComponent } from '../shared/icon/icon';
import { forgetMailLink, MailLink, rememberMailLink } from './mail-link';

export const MAIL_LINK = new InjectionToken<MailLink>('Mail terminal link');

type State = RemoteConnectionState | 'ended';
type Screen = { sequence: number; text?: string };

@Component({
  selector: 'app-root',
  imports: [FormsModule, IconComponent],
  templateUrl: './mail-terminal.html',
  styleUrl: './mail-terminal.scss',
})
export class MailTerminalComponent {
  private readonly link = inject(MAIL_LINK);
  private readonly output = viewChild<ElementRef<HTMLElement>>('output');
  private readonly client = new RemoteBridgeClient(undefined, undefined, {
    id: this.link.id,
    ready: (value) => this.authorized(value),
  });
  private poll?: ReturnType<typeof setTimeout>;
  private deadline = 0;
  private sequence?: number;
  private generation = 0;
  private stopped = false;

  protected readonly state = signal<State>('connecting');
  protected readonly ready = computed(() => this.state() === 'ready');
  protected readonly minutes = signal(0);
  protected readonly expiring = computed(() => this.minutes() <= 2);
  protected readonly terminal = signal('');
  protected readonly workspace = signal('');
  protected readonly agent = signal('');
  protected readonly text = signal('');
  protected readonly draft = signal('');
  protected readonly sending = signal(false);
  protected readonly error = signal('');
  protected readonly delivered = signal(false);
  protected readonly base = document.baseURI;
  protected readonly keys = [
    { action: 'escape', label: 'Esc', en: 'Escape' },
    { action: 'tab', label: 'Tab', en: 'Tab' },
    { action: 'up', label: '↑', en: 'Up' },
    { action: 'down', label: '↓', en: 'Down' },
    { action: 'left', label: '←', en: 'Left' },
    { action: 'right', label: '→', en: 'Right' },
    { action: 'backspace', label: '⌫', en: 'Backspace' },
    { action: 'enter', label: 'Enter', en: 'Enter' },
  ];

  constructor() {
    const viewport = trackVisualViewport(document.documentElement);
    const off = this.client.onStateChange((state) => this.connection(state));
    const timer = setInterval(() => this.updateClock(), 1000);
    const visible = () => {
      this.updateClock();
      if (!document.hidden && this.ready()) this.refresh();
    };
    document.addEventListener('visibilitychange', visible);
    inject(DestroyRef).onDestroy(() => {
      this.stopped = true;
      off();
      viewport();
      clearInterval(timer);
      clearTimeout(this.poll);
      document.removeEventListener('visibilitychange', visible);
      this.client.forget();
    });
    if (this.link.secret) {
      this.client.setToken(this.link.secret);
      this.link.secret = null;
    } else {
      this.end();
    }
  }


  private authorized(info: MailSessionReady): void {
    rememberMailLink(this.link.id, info);
    this.terminal.set(info.terminal);
    this.workspace.set(info.workspace);
    this.agent.set(info.agent);
    this.deadline = Date.now() + info.remainingMs;
    this.updateClock();
  }

  private updateClock(): void {
    if (this.stopped || !this.deadline) return;
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) {
      this.end();
      return;
    }
    this.minutes.set(Math.ceil(remaining / 60_000));
  }

  private connection(state: RemoteConnectionState): void {
    if (this.stopped) return;
    ++this.generation;
    clearTimeout(this.poll);
    if (state === 'unauthorized') {
      this.end();
      return;
    }
    this.state.set(state);
    if (state === 'ready') this.refresh();
  }

  protected end(): void {
    if (this.stopped) return;
    this.stopped = true;
    ++this.generation;
    clearTimeout(this.poll);
    forgetMailLink(this.link.id);
    this.client.forget();
    this.text.set('');
    this.draft.set('');
    this.error.set('');
    this.terminal.set('');
    this.workspace.set('');
    this.state.set('ended');
  }

  private refresh(): void {
    clearTimeout(this.poll);
    void this.update(++this.generation);
  }

  private async update(generation: number): Promise<void> {
    if (!this.ready() || this.stopped) return;
    try {
      const screen = await this.client.invoke<Screen>('mail_screen', { since: this.sequence });
      if (generation !== this.generation || this.stopped) return;
      if (screen.text !== undefined) {
        const el = this.output()?.nativeElement;
        const follow =
          this.sequence === undefined ||
          !el ||
          el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        this.sequence = screen.sequence;
        this.text.set(screen.text);
        if (follow)
          requestAnimationFrame(() => {
            const output = this.output()?.nativeElement;
            if (output) output.scrollTop = output.scrollHeight;
          });
      }
    } catch (e) {
      if (e === 'terminal_closed' || e === 'link_expired') this.end();
    }
    if (generation === this.generation && this.ready() && !this.stopped) {
      this.poll = setTimeout(() => void this.update(generation), document.hidden ? 3500 : 600);
    }
  }

  protected submitKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.keyCode === 229)
      return;
    event.preventDefault();
    void this.send('text');
  }

  protected async send(action: string): Promise<void> {
    if (this.sending() || !this.ready() || this.stopped) return;
    const text = action === 'text' ? this.draft() : '';
    if (action === 'text' && !text.trim()) return;
    this.sending.set(true);
    this.error.set('');
    this.delivered.set(false);
    try {
      await this.client.invoke('mail_reply', { action, text });
      if (this.stopped) return;
      if (action === 'text' && this.draft() === text) this.draft.set('');
      this.delivered.set(true);
      this.refresh();
    } catch (e) {
      if (e === 'terminal_closed' || e === 'link_expired') {
        this.end();
        return;
      }
      this.error.set(
        e === 'single_line_required'
          ? 'This terminal accepts single-line replies only.'
          : e === 'invalid_reply'
            ? 'Shorten the reply and remove control characters.'
            : 'Delivery is uncertain. Check the terminal before resending.',
      );
    } finally {
      this.sending.set(false);
    }
  }
}
