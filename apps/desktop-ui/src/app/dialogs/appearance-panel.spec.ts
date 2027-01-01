import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { AppIconService } from '../core/services/app-icon.service';
import { AppearancePanelComponent } from './appearance-panel';

const originalModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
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
