import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import {
  createAppThemePalette,
  DEFAULT_THEME,
  THEME_IDS,
  THEME_PRESETS,
  type ThemeId,
} from '../models/theme-palette';
import { invoke } from './backend-bridge';
import { isTauriRuntime } from './tauri-runtime';

export const UI_FONT_SIZES = [12, 13, 14, 15, 16] as const;
export const SYSTEM_UI_FONT = 'system-ui';

type UiFontSize = (typeof UI_FONT_SIZES)[number];
export type MotionMode = 'animation' | 'fast';
export type MotionPace = 'snappy' | 'balanced' | 'gentle';

interface AppearancePreferences {
  readonly motion: MotionMode;
  readonly pace: MotionPace;
  readonly family: string | null;
  readonly size: UiFontSize;
  readonly theme: ThemeId;
  readonly useWorkspaceAccent: boolean;
}

const STORAGE_KEY = 'termexo.appearance';
const DEFAULTS: AppearancePreferences = {
  motion: 'animation',
  pace: 'balanced',
  family: null,
  size: 13,
  theme: DEFAULT_THEME,
  useWorkspaceAccent: true,
};

function normalizeFamily(value: unknown): string | null {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 100 && !/[\u0000-\u001f\u007f"\\,;]/.test(name) ? name : null;
}

function normalizeSize(value: unknown): UiFontSize {
  return UI_FONT_SIZES.find((size) => size === value) ?? DEFAULTS.size;
}

function readAppearance(value: string | null): AppearancePreferences {
  try {
    const stored = value ? (JSON.parse(value) as Partial<AppearancePreferences> | null) : null;
    return {
      motion: stored?.motion === 'fast' ? 'fast' : DEFAULTS.motion,
      pace: stored?.pace === 'gentle' || stored?.pace === 'snappy' ? stored.pace : DEFAULTS.pace,
      family: normalizeFamily(stored?.family),
      size: normalizeSize(stored?.size),
      theme: THEME_IDS.find((id) => id === stored?.theme) ?? DEFAULT_THEME,
      useWorkspaceAccent: stored?.useWorkspaceAccent !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

function browserStorage(view: Window | null): Storage | undefined {
  try {
    return view?.localStorage;
  } catch {
    return undefined;
  }
}

@Injectable({ providedIn: 'root' })
export class AppearancePreferencesService {
  private readonly document = inject(DOCUMENT);
  private readonly view = this.document.defaultView;
  private readonly storage = browserStorage(this.view);
  private readonly preferences = signal(DEFAULTS);
  readonly value = this.preferences.asReadonly();
  private readonly reduced = this.view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  readonly reducedMotion = signal(!!this.reduced?.matches);
  readonly animate = computed(() => this.value().motion === 'animation' && !this.reducedMotion());
  readonly duration = computed(() => ({ snappy: 145, balanced: 210, gentle: 300 })[this.value().pace]);
  readonly theme = computed(() => this.value().theme);
  readonly useWorkspaceAccent = computed(() => this.value().useWorkspaceAccent);
  readonly presetAccent = computed(() => THEME_PRESETS[this.theme()].accent);
  private workspaceColor?: string;

  constructor() {
    try {
      this.apply(readAppearance(this.storage?.getItem(STORAGE_KEY) ?? null));
    } catch {
      this.apply(DEFAULTS);
    }

    const sync = (event: StorageEvent) => {
      if (event.storageArea === this.storage && (event.key === STORAGE_KEY || event.key === null)) {
        this.apply(readAppearance(event.newValue));
      }
    };
    this.view?.addEventListener('storage', sync);
    const motionChanged = (event: MediaQueryListEvent) => this.reducedMotion.set(event.matches);
    this.reduced?.addEventListener?.('change', motionChanged);
    inject(DestroyRef).onDestroy(() => {
      this.view?.removeEventListener('storage', sync);
      this.reduced?.removeEventListener?.('change', motionChanged);
    });
  }

  setMotion(motion: MotionMode): void {
    this.save({ ...this.value(), motion });
  }

  setPace(pace: MotionPace): void {
    this.save({ ...this.value(), pace });
  }

  setFamily(value: string | null): void {
    this.save({ ...this.value(), family: normalizeFamily(value) });
  }

  setTheme(theme: ThemeId): void {
    this.save({ ...this.value(), theme });
  }

  setUseWorkspaceAccent(useWorkspaceAccent: boolean): void {
    this.save({ ...this.value(), useWorkspaceAccent });
  }

  setWorkspaceColor(color?: string): void {
    if (color !== this.workspaceColor) {
      this.workspaceColor = color;
      this.applyPalette(this.value());
    }
  }

  setSize(size: UiFontSize): void {
    this.save({ ...this.value(), size: normalizeSize(size) });
  }

  reset(): void {
    this.save(DEFAULTS);
  }

  private save(value: AppearancePreferences): void {
    this.apply(value);
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
      // Keep the change for this window even if it cannot be persisted.
    }
  }

  private apply(value: AppearancePreferences): void {
    this.preferences.set(value);
    const color = THEME_PRESETS[value.theme].inset;
    const meta = this.document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta && meta.content !== color) {
      meta.content = color;
      if (isTauriRuntime() && navigator.platform.startsWith('Win')) {
        void invoke('set_startup_color', { color }).catch(error => {
          console.warn('Could not save the startup color', error);
        });
      }
    }
    const root = this.document.documentElement;
    root.dataset['motion'] = value.motion;
    root.style.setProperty('--motion-duration', this.duration() + 'ms');
    this.applyPalette(value);
    const style = this.document.documentElement.style;
    style.setProperty('--ui-text-scale', String(value.size / DEFAULTS.size));
    if (value.family) {
      const selected = value.family === SYSTEM_UI_FONT ? SYSTEM_UI_FONT : `"${value.family}"`;
      style.setProperty('--ui-font-choice', `${selected}, var(--font-ui-default)`);
    } else {
      style.removeProperty('--ui-font-choice');
    }
  }

  private applyPalette(value: AppearancePreferences): void {
    const p = createAppThemePalette(
      value.useWorkspaceAccent ? this.workspaceColor : undefined,
      value.theme,
    );
    const tokens = {
      '--color-primary': p.accent,
      '--color-accent': p.accent,
      '--accent': p.accent,
      '--color-base-100': p.surface0,
      '--surface-0': p.surface0,
      '--color-base-200': p.surface1,
      '--surface-1': p.surface1,
      '--color-base-300': p.surface2,
      '--surface-2': p.surface2,
      '--color-base-content': p.text,
      '--text': p.text,
      '--color-neutral': p.surfaceRaised,
      '--color-neutral-content': p.text,
      '--surface-raised': p.surfaceRaised,
      '--surface-inset': p.surfaceInset,
      '--sidebar': p.sidebar,
      '--primary-soft': p.primarySoft,
    };
    for (const [key, color] of Object.entries(tokens)) {
      this.document.documentElement.style.setProperty(key, color);
    }
  }
}
