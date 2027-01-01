import { Component, computed, inject, input, signal } from '@angular/core';

import '../core/i18n/conversation-label.i18n';
import { I18nService } from '../core/i18n/i18n.service';
import type { ProviderQuota, QuotaEntry } from '../core/models/agent.models';
import { localizeQuotaLabel } from '../core/models/quota-label';
import { ACCOUNT_QUOTA_PREFIX } from '../core/models/terminal-quota';
import { AGENT_ICONS } from '../core/models/workspace.models';
import { IconComponent } from '../shared/icon/icon';

const WARN_PERCENT = 75;
const DANGER_PERCENT = 90;
/** Labels the backend gives these windows. Codex names its weekly one by its length. */
const WINDOWS = [
  { short: '5h', labels: ['5-hour window', '5 小时窗口'] },
  { short: '7d', labels: ['Weekly allowance', '7-day window', '每周额度', '7 天窗口'] },
] as const;
const AGENTS: Readonly<Record<string, { icon: string; name: string }>> = {
  'Claude Code': { icon: AGENT_ICONS.claude, name: 'Claude' },
  Codex: { icon: AGENT_ICONS.codex, name: 'Codex' },
};

interface UsageWindow {
  short: string;
  percent: number | null;
  level: 'normal' | 'warn' | 'danger';
}

interface UsageLimit {
  label: string;
  used: string;
  /** "Resets Sun, Jan 3 at 9:00 AM" */
  resets: string;
  /** "in 2d 18h" */
  left: string;
  level: UsageWindow['level'];
}

const CARD_WIDTH = 300;
const MINUTE = 60_000;

/** How much of each signed-in Claude and Codex account is used, always in view. */
@Component({
  selector: 'app-usage-chips',
  imports: [IconComponent],
  template: `
    @for (chip of chips(); track chip.id) {
      <span class="chip" role="img" data-testid="usage-chip" [attr.aria-label]="chip.description"
        (pointerenter)="show($event, chip.id)" (pointerleave)="hovered.set(null)">
        <app-icon [name]="chip.icon" [size]="14" />
        @if (chip.account) {
          <span class="account">{{ chip.account }}</span>
        }
        @for (window of chip.windows; track window.short) {
          <span class="window" [attr.data-level]="window.level">
            <span class="reading">
              <small>{{ window.short }}</small>
              {{ window.percent === null ? '–' : window.percent + '%' }}
            </span>
            <i aria-hidden="true"><b [style.width.%]="window.percent ?? 0"></b></i>
          </span>
        }
      </span>
    }
    @if (card(); as open) {
      <div class="card" role="presentation" data-testid="usage-card" [style.left.px]="open.left" [style.top.px]="open.top">
        <header><app-icon [name]="open.icon" [size]="15" /> {{ open.name }}</header>
        @for (limit of open.limits; track limit.label) {
          <section [attr.data-level]="limit.level">
            <p><strong>{{ limit.label }}</strong><span class="used">{{ limit.used }}</span></p>
            @if (limit.resets) {
              <p class="resets"><span>{{ limit.resets }}</span>@if (limit.left) { <span>{{ limit.left }}</span> }</p>
            }
          </section>
        }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex: none; align-items: center; gap: 2px; }
    .chip { display: flex; height: 26px; align-items: center; gap: 8px; padding: 0 8px;
      color: var(--text-secondary); font-size: var(--ui-text-12); white-space: nowrap; }
    .chip:hover { color: var(--text); }
    .account { max-width: 90px; overflow: hidden; text-overflow: ellipsis; }
    .window { --level: var(--text-muted); display: flex; flex-direction: column; gap: 2px;
      font-variant-numeric: tabular-nums; line-height: 1.15; }
    .window[data-level='warn'] { --level: var(--color-warning); color: var(--level); }
    .window[data-level='danger'] { --level: var(--color-error); color: var(--level); }
    small { font-size: inherit; opacity: .7; }
    i { display: block; height: 2px; overflow: hidden; border-radius: 1px;
      background: color-mix(in srgb, currentColor 18%, transparent); }
    b { display: block; height: 100%; background: var(--level); }
    .card { position: fixed; z-index: var(--z-popover); width: 300px; padding: 12px 14px;
      border: 1px solid var(--border-strong); border-radius: 10px; background: var(--surface-raised);
      box-shadow: 0 14px 36px rgb(0 0 0 / 45%); color: var(--text); font-size: var(--ui-text-13);
      pointer-events: none; }
    header { display: flex; align-items: center; gap: 7px; font-weight: 650; }
    section { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border); }
    p { display: flex; justify-content: space-between; gap: 12px; margin: 0; white-space: nowrap;
      font-variant-numeric: tabular-nums; }
    strong { font-weight: 600; }
    .resets { margin-top: 4px; color: var(--text-secondary); font-size: var(--ui-text-12); }
    section[data-level='warn'] .used { color: var(--color-warning); }
    section[data-level='danger'] .used { color: var(--color-error); }
  `,
})
export class UsageChipsComponent {
  private readonly i18n = inject(I18nService);
  readonly quotas = input.required<readonly ProviderQuota[]>();
  /** Quota ids the open panes spend, shown even when their usage cannot be read. */
  readonly inUse = input<ReadonlySet<string>>(new Set());

  protected readonly hovered = signal<{ id: string; left: number; top: number; now: number } | null>(null);

  protected readonly card = computed(() => {
    const hovered = this.hovered();
    const chip = hovered && this.chips().find((item) => item.id === hovered.id);
    return chip ? { ...hovered, icon: chip.icon, name: chip.name, limits: this.limits(chip.quota, hovered.now) } : null;
  });

  protected readonly chips = computed(() => {
    const shown = this.quotas().filter(
      (quota) =>
        quota.profileId.startsWith(ACCOUNT_QUOTA_PREFIX) &&
        quota.provider in AGENTS &&
        (this.inUse().has(quota.profileId) ||
          quota.entries.some((entry) => entry.percent !== undefined)),
    );
    return shown.map((quota) => {
      const agent = AGENTS[quota.provider];
      const alone = shown.filter((other) => other.provider === quota.provider).length === 1;
      const name = alone ? agent.name : `${agent.name} · ${quota.profileName}`;
      return {
        id: quota.profileId,
        name,
        quota,
        icon: agent.icon,
        // The mark already says which agent it is; a name is only needed to tell two apart.
        account: alone ? '' : quota.profileName,
        windows: WINDOWS.map(({ short, labels }) => usageWindow(short, labels, quota.entries)),
        description: this.description(name, quota),
      };
    });
  });

  protected show(event: PointerEvent, id: string): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.hovered.set({
      id,
      left: Math.max(8, Math.min(box.left, globalThis.innerWidth - CARD_WIDTH - 8)),
      top: box.bottom + 6,
      now: Date.now(),
    });
  }

  /** The same facts in words, for who does not point at things. */
  private description(name: string, quota: ProviderQuota): string {
    const known = quota.entries.some((entry) => entry.percent !== undefined);
    const lines = this.limits(quota, Date.now()).map(({ label, used, resets }) =>
      `${label}: ${used}${resets ? ` · ${resets}` : ''}`);
    return [name, ...(known ? lines : [this.i18n.t('usage.unknown')])].join('\n');
  }

  /** The 5-hour and the 7-day limit, then any limit that is for one model only. */
  private limits(quota: ProviderQuota, now: number): UsageLimit[] {
    const main = WINDOWS.map(({ short, labels }) => {
      const entry = quota.entries.find((item) => (labels as readonly string[]).includes(item.label));
      return this.limit(this.i18n.t(`usage.window${short}`), entry, now, short === '5h');
    });
    const named = new Set<string>(WINDOWS.flatMap(({ labels }) => [...labels]));
    const others = quota.entries
      .filter((entry) => entry.percent !== undefined && !named.has(entry.label))
      .map((entry) =>
        this.limit(localizeQuotaLabel(entry.label, (key, params) => this.i18n.t(key, params)), entry, now, false));
    return [...main, ...others];
  }

  private limit(label: string, entry: QuotaEntry | undefined, now: number, sayToday: boolean): UsageLimit {
    if (entry?.percent === undefined) {
      return { label, used: this.i18n.t('usage.noReading'), resets: '', left: '', level: 'normal' };
    }
    const percent = rounded(entry.percent);
    const used = this.i18n.t('usage.used', { percent });
    const at = entry.resetsAt;
    if (!at) return { label, used, resets: '', left: '', level: levelOf(percent) };
    if (at <= now) {
      return { label, used, resets: this.i18n.t('usage.resetPassed'), left: '', level: levelOf(percent) };
    }
    const day = sayToday && new Date(at).toDateString() === new Date(now).toDateString()
      ? this.i18n.t('usage.today')
      : this.format(at, { weekday: 'short', month: 'short', day: 'numeric' });
    const time = this.format(at, { hour: 'numeric', minute: '2-digit' });
    return {
      label,
      used,
      resets: this.i18n.t('usage.resets', { day, time }),
      left: this.i18n.t('usage.in', { left: timeLeft(at - now) }),
      level: levelOf(percent),
    };
  }

  private format(value: number, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.i18n.activeLanguage(), options).format(value);
  }
}

/** "2d 18h", "3h 5m", "12m" */
function timeLeft(milliseconds: number): string {
  const minutes = Math.max(1, Math.round(milliseconds / MINUTE));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return `${days}d ${hours}h`;
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

const rounded = (percent: number): number => Math.round(Math.min(100, Math.max(0, percent)));

const levelOf = (percent: number): UsageWindow['level'] =>
  percent >= DANGER_PERCENT ? 'danger' : percent >= WARN_PERCENT ? 'warn' : 'normal';

function usageWindow(
  short: string,
  labels: readonly string[],
  entries: readonly QuotaEntry[],
): UsageWindow {
  // A limit on one model has a longer label and is only in the card.
  const share = entries.find((entry) => labels.includes(entry.label))?.percent;
  if (share === undefined) return { short, percent: null, level: 'normal' };
  const percent = rounded(share);
  return { short, percent, level: levelOf(percent) };
}
