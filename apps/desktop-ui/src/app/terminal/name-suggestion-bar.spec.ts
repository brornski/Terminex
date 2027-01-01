import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import { NameSuggestionBarComponent } from './name-suggestion-bar';

describe('NameSuggestionBarComponent', () => {
  let typing: HTMLTextAreaElement;

  beforeEach(() => {
    typing = document.createElement('textarea');
    document.body.append(typing);
    typing.focus();
  });
  afterEach(() => typing.remove());

  function mount(name = 'Azure setup') {
    TestBed.inject(I18nService).setPreference('en');
    const fixture = TestBed.createComponent(NameSuggestionBarComponent);
    fixture.componentRef.setInput('name', name);
    document.body.append(fixture.nativeElement);
    const heard = { accepted: vi.fn(), edited: vi.fn(), declined: vi.fn() };
    fixture.componentInstance.accepted.subscribe(heard.accepted);
    fixture.componentInstance.edited.subscribe(heard.edited);
    fixture.componentInstance.declined.subscribe(heard.declined);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const press = async (label: string) => {
      const button = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      button.dispatchEvent(down);
      button.click();
      fixture.detectChanges();
      await fixture.whenStable();
      return down;
    };
    return { fixture, root, heard, press };
  }

  it('does not take focus when it appears or when Yes or No is pressed', async () => {
    const { root, heard, press } = mount();
    expect(root.textContent).toContain('Rename to “Azure setup”?');
    expect(document.activeElement).toBe(typing);
    expect((await press('Yes')).defaultPrevented).toBe(true);
    expect((await press('No')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(typing);
    expect(heard.accepted).toHaveBeenCalledOnce();
    expect(heard.declined).toHaveBeenCalledOnce();
  });

  it('Edit opens the name for typing, Enter saves it and Escape goes back', async () => {
    const { fixture, root, heard, press } = mount();
    await press('Edit');
    const input = root.querySelector('input')!;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('Azure setup');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('input')).toBeNull();

    await press('Edit');
    root.querySelector('input')!.value = 'Azure for Navi';
    root.querySelector('input')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(heard.edited).toHaveBeenCalledExactlyOnceWith('Azure for Navi');
  });

  it('shows markup in a name as text', () => {
    const { root } = mount('<img src=x onerror=alert(1)>');
    expect(root.querySelector('img')).toBeNull();
    expect(root.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
