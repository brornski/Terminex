import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppStateService } from '../core/services/app-state.service';
import { WechatNotificationsService } from '../core/services/wechat-notifications.service';
import { runtimeMode } from '../core/services/tauri-runtime';
import type { WechatSettings } from '../core/models/wechat-notifications';
import { ThirdPartyNotificationsService } from '../core/services/third-party-notifications.service';

@Component({
  selector: 'app-wechat-notifications-panel',
  imports: [FormsModule],
  template: ` <section class="wechat-panel">
    <h3>WeChat notifications</h3>
    <p>
      Uses your signed-in Windows
      WeChat desktop app. Off by default. Selected events go to the recipient. Alerts never approve actions.
    </p>
    @if (!available) {
      <p role="status">Available on Windows  desktop only.</p>
    }
    @if (available && notifications.initialized() && !notifications.enabled()) {
      <p role="status">Notifications are paused. Your settings are saved. Use the top bar switch to resume.</p>
    }
    <fieldset [disabled]="!available || busy()">
      <legend>Recipient</legend>
      <label
        ><input
          type="checkbox"
          class="checkbox checkbox-sm"
          [ngModel]="draft().enabled"
          (ngModelChange)="patch({ enabled: $event })"
        />Enable WeChat notifications</label
      >
      <label
        >Full contact / group name<input
          class="input input-bordered"
          [ngModel]="draft().target"
          (ngModelChange)="patch({ target: $event })"
      /></label>
      <p>
        Defaults to File Transfer. The search result and chat title must match exactly. Unsupported versions, duplicate names or existing drafts prevent sending. This switches chats in WeChat.
      </p>
    </fieldset>
    <fieldset [disabled]="!available || busy()">
      <legend>Events</legend>
      <div class="events">
        <label
          ><input
            type="checkbox"
            [ngModel]="draft().completed"
            (ngModelChange)="patch({ completed: $event })"
          />Task complete</label
        >
        <label
          ><input
            type="checkbox"
            [ngModel]="draft().errors"
            (ngModelChange)="patch({ errors: $event })"
          />Errors / rate limits</label
        >
        <label
          ><input
            type="checkbox"
            [ngModel]="draft().approval"
            (ngModelChange)="patch({ approval: $event })"
          />Waiting for approval</label
        >
        <label
          ><input
            type="checkbox"
            [ngModel]="draft().input"
            (ngModelChange)="patch({ input: $event })"
          />Waiting for input</label
        >
      </div>
    </fieldset>
    <fieldset [disabled]="!available || busy()">
      <legend>Projects</legend>
      <label
        ><input
          type="checkbox"
          [checked]="draft().allWorkspaces"
          (change)="allProjects($any($event.target).checked)"
        />All projects (otherwise only those selected below)</label
      >
      @if (!draft().allWorkspaces) {
        @for (workspace of state.workspaces(); track workspace.id) {
          <label
            ><input
              type="checkbox"
              [checked]="draft().workspaceIds.includes(workspace.id)"
              (change)="toggleProject(workspace.id, $any($event.target).checked)"
            />{{ workspace.name }}</label
          >
        } @empty {
          <p>Add a workspace first.</p>
        }
        @if (!draft().workspaceIds.length) {
          <p>Select a project to receive notifications.</p>
        }
      }
    </fieldset>
    @if (busy()) {
      <p class="feedback" role="status">{{ busyLabel() }}</p>
    }
    @if (message()) {
      <p
        class="feedback"
        [class.error]="messageError()"
        [attr.role]="messageError() ? 'alert' : 'status'"
      >
        {{ message() }}
      </p>
    }
    @if (flow.error()) {
      <p class="error" role="alert">{{ flow.error() }}</p>
    }
    <div class="buttons">
      <button
        type="button"
        class="btn btn-primary btn-sm"
        [disabled]="!available || busy()"
        (click)="save()"
      >
        Save settings
      </button>
      <button type="button" class="btn btn-sm" [disabled]="!available || busy()" (click)="probe()">
        Check recipient without sending
      </button>
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        [disabled]="!available || busy()"
        (click)="refresh()"
      >
        Refresh history
      </button>
    </div>
    <details>
      <summary>Checks and delivery</summary>
      <p>
        Checking verifies the recipient and controls without typing or sending. Test delivery separately. Submitted means the message appeared in WeChat. Read status is unknown. Automatic retries are disabled to avoid duplicates.
      </p>
    </details>
    <h4>Recent notifications</h4>
    @for (item of flow.history(); track item.id) {
      <article>
        <strong>{{ statusLabel(item.status) }} · {{ item.target }}</strong
        ><small>{{ kindLabel(item.kind) }} · {{ time(item.createdAt) }}</small>
        <p>{{ item.detail }}</p>
      </article>
    } @empty {
      <p>No delivery history. Previous events are not resent. Regular Shell sessions, long-running services and login terminals are excluded.</p>
    }
  </section>`,
  styles: [
    `
      fieldset {
        min-width: 0;
        border: 1px solid var(--border);
        border-radius: var(--radius-field);
        padding: 8px 12px;
        margin: 14px 0;
        background: var(--surface-inset);
      }
      legend {
        font-size: var(--ui-text-12);
        font-weight: 600;
        padding: 0 5px;
      }
      summary {
        font-size: var(--ui-text-12);
        color: var(--text-secondary);
        cursor: pointer;
        margin: 12px 0;
      }
      .feedback {
        padding: 10px 12px;
        border-left: 3px solid var(--color-primary);
        background: var(--primary-soft);
        overflow-wrap: anywhere;
      }
      .wechat-panel {
        padding: 20px;
        min-width: 0;
        max-width: 850px;
      }
      h3,
      h4 {
        font-size: var(--ui-text-16);
        font-weight: 600;
        margin-bottom: 12px;
      }
      p,
      small {
        font-size: var(--ui-text-12);
        line-height: 1.7;
        color: var(--text-secondary);
      }
      label {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: var(--ui-text-13);
        margin: 12px 0;
        flex-wrap: wrap;
      }
      input[type='text'],
      .input {
        width: 100%;
      }
      .events,
      .buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
      }
      article {
        border-top: 1px solid var(--border);
        padding: 10px 0;
      }
      small {
        display: block;
      }
      .error {
        color: var(--color-error);
      }
      .feedback.error {
        border-left-color: var(--color-error);
        background: color-mix(in srgb, var(--color-error) 8%, var(--surface-inset));
      }
    `,
  ],
})
export class WechatNotificationsPanelComponent {
  protected readonly state = inject(AppStateService);
  protected readonly flow = inject(WechatNotificationsService);
  protected readonly notifications = inject(ThirdPartyNotificationsService);
  protected readonly available = runtimeMode() === 'desktop';
  protected readonly draft = signal<WechatSettings>({
    ...this.flow.settings(),
    workspaceIds: [...this.flow.settings().workspaceIds],
  });
  protected readonly busy = signal(false);
  protected readonly busyLabel = signal('');
  protected readonly message = signal('');
  protected readonly messageError = signal(false);
  constructor() {
    if (this.available) void this.refresh(true);
  }
  protected patch(patch: Partial<WechatSettings>): void {
    this.draft.update((value) => ({ ...value, ...patch }));
  }
  protected allProjects(checked: boolean): void {
    this.patch({ allWorkspaces: checked });
  }
  protected toggleProject(id: string, checked: boolean): void {
    const ids = new Set(this.draft().workspaceIds);
    if (checked) ids.add(id);
    else ids.delete(id);
    this.patch({ workspaceIds: [...ids], allWorkspaces: false });
  }
  protected async operation(operation: () => Promise<void>, label: string): Promise<void> {
    if (this.busy()) return;
    this.busyLabel.set(label);
    this.busy.set(true);
    this.message.set('');
    this.messageError.set(false);
    try {
      await operation();
    } catch (error) {
      this.messageError.set(true);
      this.message.set(String(error));
    } finally {
      this.busy.set(false);
    }
  }
  protected async save(): Promise<void> {
    await this.operation(async () => {
      await this.flow.save(this.draft());
      this.message.set('Settings saved.');
    }, 'Saving notification settings…');
  }
  protected async probe(): Promise<void> {
    await this.operation(async () => {
      const result = await this.flow.probe(this.draft().target);
      this.messageError.set(result.status !== 'ready');
      this.message.set(
        result.status === 'ready'
          ? 'Recipient verified. The chat is open, input is empty and Send is visible. No message was entered or sent. Verify delivery separately.'
          : result.detail,
      );
    }, 'Checking WeChat recipient without sending a message…');
  }
  protected async refresh(initial = false): Promise<void> {
    await this.operation(async () => {
      await this.flow.refresh();
      if (initial)
        this.draft.set({
          ...this.flow.settings(),
          workspaceIds: [...this.flow.settings().workspaceIds],
        });
      if (!initial) this.message.set('History refreshed. Unsaved settings preserved.');
    }, 'Loading notification history…');
  }
  protected kindLabel(kind: string): string {
    return (
      (
        {
          completed: 'Task complete',
          error: 'Error / rate limit',
          approval: 'Waiting for approval',
          input: 'Waiting for input',
        } as Record<string, string>
      )[kind] ?? kind
    );
  }
  protected statusLabel(status: string): string {
    return (
      (
        {
          pending: 'Pending',
          submitted: 'Submitted to WeChat',
          failed: 'Not sent',
          uncertain: 'Unconfirmed',
        } as Record<string, string>
      )[status] ?? status
    );
  }
  protected time(value: number): string {
    return new Date(value).toLocaleString();
  }
}
