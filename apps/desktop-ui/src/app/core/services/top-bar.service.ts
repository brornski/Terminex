import { Injectable, computed, signal } from '@angular/core';

/** The pieces of the top bar, in the order they stand in. */
export const TOP_BAR_ITEMS = [
  'tabs', 'files', 'new', 'layout', 'tools', 'usage', 'workCenter', 'workStatus',
] as const;
export type TopBarItem = (typeof TOP_BAR_ITEMS)[number];

const STORAGE_KEY = 'termexo.topBar';
const DEFAULT_KEPT: readonly TopBarItem[] = ['new', 'usage', 'workCenter', 'workStatus'];

interface TopBarChoice {
  collapsed: boolean;
  /** What stays when the bar is collapsed. */
  kept: readonly TopBarItem[];
}

const DEFAULT_CHOICE: TopBarChoice = { collapsed: true, kept: DEFAULT_KEPT };

/** Which buttons the top bar shows. Collapsed, it shows only the ones a person chose to keep. */
@Injectable({ providedIn: 'root' })
export class TopBarService {
  private readonly choice = signal(read());
  readonly collapsed = computed(() => this.choice().collapsed);
  private readonly kept = computed(() => new Set(this.choice().kept));

  shows(item: TopBarItem): boolean {
    return !this.collapsed() || this.keeps(item);
  }

  keeps(item: TopBarItem): boolean {
    return this.kept().has(item);
  }

  setCollapsed(collapsed: boolean): void {
    this.save({ ...this.choice(), collapsed });
  }

  setKept(item: TopBarItem, keep: boolean): void {
    const kept = TOP_BAR_ITEMS.filter((other) => (other === item ? keep : this.keeps(other)));
    this.save({ ...this.choice(), kept });
  }

  reset(): void {
    this.save(DEFAULT_CHOICE);
  }

  private save(choice: TopBarChoice): void {
    this.choice.set(choice);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
      // The choice still holds for this window.
    }
  }
}

function read(): TopBarChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<TopBarChoice> | null;
    if (!saved || typeof saved.collapsed !== 'boolean' || !Array.isArray(saved.kept)) return DEFAULT_CHOICE;
    return { collapsed: saved.collapsed, kept: TOP_BAR_ITEMS.filter((item) => saved.kept!.includes(item)) };
  } catch {
    return DEFAULT_CHOICE;
  }
}
