import { Injectable, computed, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime, runtimeMode } from './tauri-runtime';

const COLORS = ['Lime', 'Emerald', 'Marigold', 'Crimson', 'Amethyst', 'Graphite'] as const;
type IconColor = (typeof COLORS)[number];
// Keep the original square IDs so upgrades preserve an explicit choice.
type IconChoice = IconColor | `${IconColor}-Circle`;
const GROUPS = [
  { shape: 'Circle', icons: COLORS.map(color => ({ color, id: `${color}-Circle` as const })) },
  { shape: 'Square', icons: COLORS.map(color => ({ color, id: color })) },
] as const;
const DEFAULT_COLOR: IconChoice = 'Crimson-Circle';
const PREVIEW_KEY = 'terminex.iconColor';

@Injectable({ providedIn: 'root' })
export class AppIconService {
  readonly groups = GROUPS;
  private readonly options = GROUPS.flatMap(group => group.icons.map(icon => icon.id));
  readonly desktop = isTauriRuntime();
  readonly available = runtimeMode() !== 'remote';
  readonly active = signal<IconChoice>(DEFAULT_COLOR);
  readonly selected = signal<IconChoice>(DEFAULT_COLOR);
  readonly pending = computed(() => this.selected() !== this.active());
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    if (this.available) void this.load();
  }

  label(color: IconChoice): string {
    return color.endsWith('-Circle') ? 'Circle ' + color.slice(0, -7) : 'Square ' + color;
  }

  path(color: IconChoice): string {
    return 'terminex-' + color.toLowerCase() + '.png';
  }

  private async load(): Promise<void> {
    this.busy.set(true);
    try {
      if (this.desktop) {
        const [active, saved] = await invoke<[IconChoice, IconChoice]>('icon_colors');
        this.active.set(active);
        this.selected.set(saved);
      } else {
        const saved = localStorage.getItem(PREVIEW_KEY);
        const color = this.options.find((c) => c === saved) ?? DEFAULT_COLOR;
        this.active.set(color);
        this.selected.set(color);
      }
      const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (link) link.href = this.path(this.active());
    } catch {
      this.error.set('Could not load your icon color.');
    } finally {
      this.busy.set(false);
    }
  }

  async select(color: IconChoice): Promise<boolean> {
    if (!this.available || this.busy() || this.selected() === color || !this.options.includes(color)) {
      return false;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.desktop) await invoke('set_icon_color', { color });
      else localStorage.setItem(PREVIEW_KEY, color);
      this.selected.set(color);
      return this.pending();
    } catch {
      this.error.set('Could not save the icon color. Try again.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  reset(): Promise<boolean> {
    return this.select(DEFAULT_COLOR);
  }

  async showPack(): Promise<void> {
    if (!this.desktop) return;
    this.error.set('');
    try {
      await invoke('show_icon_pack');
    } catch {
      this.error.set('Could not open the icon folder.');
    }
  }
}
