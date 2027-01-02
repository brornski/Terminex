import { Injectable, computed, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime, runtimeMode } from './tauri-runtime';

const COLORS = [
  'Maroon', 'Crimson', 'Orange', 'Marigold', 'Lime', 'Emerald',
  'Blue', 'Navy', 'Amethyst', 'Pink', 'Graphite', 'Transparent',
] as const;
const SILVER = ['Lime', 'Emerald', 'Marigold', 'Crimson', 'Amethyst', 'Graphite'] as const;
type LegacyColor = (typeof SILVER)[number];
// Keep both legacy IDs readable so saved choices survive the update.
type IconChoice = `White-${(typeof COLORS)[number]}` | LegacyColor | `${LegacyColor}-Circle`;
const DEFAULT_COLOR: IconChoice = 'Graphite-Circle';
const ICON_KEY = 'terminex.iconColor';

@Injectable({ providedIn: 'root' })
export class AppIconService {
  readonly icons = COLORS.map(color => ({ color, id: `White-${color}` as const }));
  readonly legacyGroups = [
    { shape: 'Circle', icons: SILVER.map(color => ({ color, id: `${color}-Circle` as const })) },
    { shape: 'Square', icons: SILVER.map(color => ({ color, id: color })) },
  ];
  private readonly options: IconChoice[] = [
    ...this.icons.map(icon => icon.id),
    ...this.legacyGroups.flatMap(group => group.icons.map(icon => icon.id)),
  ];
  readonly desktop = isTauriRuntime();
  readonly available = runtimeMode() !== 'remote';
  readonly active = signal<IconChoice>(DEFAULT_COLOR);
  readonly selected = signal<IconChoice>(DEFAULT_COLOR);
  readonly legacySelected = computed(() => !this.selected().startsWith('White-'));
  readonly pending = computed(() => this.selected() !== this.active());
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    if (this.available) void this.load();
  }

  label(color: IconChoice): string {
    if (color.startsWith('White-')) return color.slice(6);
    return color.endsWith('-Circle') ? 'Legacy Circle ' + color.slice(0, -7) : 'Legacy Square ' + color;
  }

  path(color: IconChoice): string {
    return 'terminex-' + color.toLowerCase() + '.png';
  }

  // The native preference remains authoritative. The first HTML paint runs before IPC.
  private cacheStartupIcon(color: IconChoice): void {
    try {
      localStorage.setItem(ICON_KEY, color);
    } catch {
      // A disabled or full browser cache must not turn a successful native save into an error.
    }
  }

  private async load(): Promise<void> {
    this.busy.set(true);
    try {
      if (this.desktop) {
        const [active, saved] = await invoke<[IconChoice, IconChoice]>('icon_colors');
        this.active.set(active);
        this.selected.set(saved);
        this.cacheStartupIcon(saved);
      } else {
        const saved = localStorage.getItem(ICON_KEY);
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
      if (this.desktop) {
        await invoke('set_icon_color', { color });
        this.cacheStartupIcon(color);
      } else {
        localStorage.setItem(ICON_KEY, color);
      }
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
