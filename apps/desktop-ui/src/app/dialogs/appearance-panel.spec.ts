import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { AppIconService } from '../core/services/app-icon.service';
import { AppearancePreferencesService } from '../core/services/appearance-preferences.service';
import { AppearancePanelComponent } from './appearance-panel';

const originalModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');

afterEach(() => {
  localStorage.removeItem('termexo.appearance');
  vi.unstubAllGlobals();
  if (originalModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
});

it('keeps the Windows startup surface in sync with Appearance changes and reset', async () => {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = '#0d151e';
  document.head.append(meta);
  const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
  try {
    const invoke = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('__TAURI_INTERNALS__', { invoke });
    const appearance = TestBed.inject(AppearancePreferencesService);
    appearance.setTheme('pine');
    expect(meta.content).toBe('#101a15');
    appearance.setMotion('fast');
    appearance.setTheme('black');
    expect(meta.content).toBe('#000000');
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'termexo.appearance', newValue: JSON.stringify({ theme: 'iris' }), storageArea: localStorage,
    }));
    appearance.reset();
    await Promise.resolve();
    expect(invoke.mock.calls.map(([name, args]) => [name, args.color])).toEqual([
      ['set_startup_color', '#101a15'],
      ['set_startup_color', '#000000'],
      ['set_startup_color', '#171421'],
      ['set_startup_color', '#0d151e'],
    ]);
    expect(meta.content).toBe('#0d151e');
  } finally {
    meta.remove();
    platform.mockRestore();
  }
});

it('adds balanced animation to existing themes and remembers the speed across mode changes', () => {
  localStorage.setItem('termexo.appearance', JSON.stringify({ theme: 'iris', size: 14 }));
  const fixture = TestBed.createComponent(AppearancePanelComponent);
  const root: HTMLElement = fixture.nativeElement;
  const pick = (value: string) => {
    root.querySelector<HTMLInputElement>(`[data-testid="motion-settings"] input[value="${value}"]`)!.click();
    fixture.detectChanges();
  };
  const preferences = TestBed.inject(AppearancePreferencesService);
  fixture.detectChanges();
  expect(preferences.value()).toMatchObject({ motion: 'animation', pace: 'balanced', theme: 'iris' });
  expect(document.documentElement.style.getPropertyValue('--motion-duration')).toBe('210ms');
  const preview = root.querySelector('.motion-preview');
  root.querySelector<HTMLButtonElement>('button.replay')!.click();
  fixture.detectChanges();
  expect(root.querySelector('.motion-preview')).not.toBe(preview);
  pick('gentle');
  expect(document.documentElement.style.getPropertyValue('--motion-duration')).toBe('300ms');
  pick('fast');
  expect(document.documentElement.dataset['motion']).toBe('fast');
  expect(preferences.animate()).toBe(false);
  expect(root.querySelector('.motion-preview')).toBeNull();
  expect(JSON.parse(localStorage.getItem('termexo.appearance')!)).toMatchObject({
    theme: 'iris', size: 14, motion: 'fast', pace: 'gentle',
  });
  pick('animation');
  expect(preferences.animate()).toBe(true);
  expect(root.querySelector<HTMLInputElement>('input[value="gentle"]')?.checked).toBe(true);
  pick('snappy');
  expect(preferences.duration()).toBe(145);
  preferences.reset();
  expect(preferences.value()).toMatchObject({ motion: 'animation', pace: 'balanced' });
});

it('syncs motion between windows and honors system changes without losing the chosen speed', () => {
  const query = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => query);
  const fixture = TestBed.createComponent(AppearancePanelComponent);
  const preferences = TestBed.inject(AppearancePreferencesService);
  const sync = (value: unknown) => window.dispatchEvent(new StorageEvent('storage', {
    key: 'termexo.appearance', newValue: JSON.stringify(value), storageArea: localStorage,
  }));
  sync({ motion: 'animation', pace: 'gentle' });
  fixture.detectChanges();
  expect(preferences.animate()).toBe(false);
  expect(fixture.nativeElement.querySelector('.motion-hint')?.textContent).toContain('reduced motion');
  expect(fixture.nativeElement.querySelector('.motion-preview')).toBeNull();
  query.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
  expect(preferences.animate()).toBe(true);
  expect(preferences.duration()).toBe(300);
  sync({ motion: 'fast', pace: 'snappy' });
  expect(document.documentElement.dataset['motion']).toBe('fast');
  expect(preferences.animate()).toBe(false);
  sync({ motion: 'invalid', pace: 0 });
  expect(preferences.value()).toMatchObject({ motion: 'animation', pace: 'balanced' });
});

it('prompts for a restart only after a successful desktop icon change', async () => {
  // jsdom does not implement native modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const invoke = vi.fn();
  vi.stubGlobal('__TAURI_INTERNALS__', { invoke });
  invoke.mockResolvedValueOnce(['White-Crimson', 'White-Crimson']);
  const icons = TestBed.inject(AppIconService);
  vi.unstubAllGlobals();
  await vi.waitFor(() => expect(icons.busy()).toBe(false));

  const fixture = TestBed.createComponent(AppearancePanelComponent);
  const root: HTMLElement = fixture.nativeElement;
  fixture.detectChanges();
  vi.stubGlobal('__TAURI_INTERNALS__', { invoke });
  const prompt = () => root.querySelector<HTMLDialogElement>('dialog[open]');
  const choose = async (id: string) => {
    root.querySelector<HTMLInputElement>('input[name="app-icon"][value="' + id + '"]')!.click();
    await vi.waitFor(() => expect(icons.busy()).toBe(false));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  expect(prompt()).toBeNull();
  invoke.mockRejectedValueOnce(new Error('Write failed'));
  await choose('White-Emerald');
  expect(prompt()).toBeNull();
  expect(icons.selected()).toBe('White-Crimson');

  invoke.mockResolvedValueOnce(undefined);
  await choose('White-Blue');
  expect(prompt()?.textContent).toContain('Restart Terminex');
  expect(prompt()?.textContent).toContain('Blue');
  expect(prompt()?.textContent).toContain('Fully exit Terminex');
  expect(prompt()?.querySelector('img')?.getAttribute('src')).toBe('terminex-white-blue.png');
  prompt()!.querySelector('button')!.click();
  fixture.detectChanges();
  expect(prompt()).toBeNull();
  expect(icons.pending()).toBe(true);

  invoke.mockResolvedValueOnce(undefined);
  await choose('White-Crimson');
  expect(prompt()).toBeNull();
  expect(icons.pending()).toBe(false);
  const legacy = root.querySelector('details.legacy-icons')!;
  expect(legacy.hasAttribute('open')).toBe(false);
  expect(legacy.querySelectorAll('input[type=radio]')).toHaveLength(12);
  legacy.querySelector('summary')!.click();
  invoke.mockResolvedValueOnce(undefined);
  await choose('Crimson-Circle');
  expect(prompt()?.textContent).toContain('Legacy Circle Crimson');
  expect(prompt()?.querySelector('img')?.getAttribute('src')).toBe('terminex-crimson-circle.png');
});
