import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { PaneColorMenuComponent } from './pane-color-menu';

function mount(color: string | null = null) {
  const fixture = TestBed.createComponent(PaneColorMenuComponent);
  fixture.componentRef.setInput('color', color);
  const picked = vi.fn();
  fixture.componentInstance.picked.subscribe(picked);
  document.body.append(fixture.nativeElement);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const dot = root.querySelector<HTMLButtonElement>('[data-testid=pane-color]')!;
  const open = async () => {
    dot.click();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const choices = () => [...root.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]')];
  return { fixture, root, dot, open, choices, picked };
}

describe('PaneColorMenuComponent', () => {
  it('offers eight colors and none, and reports the one chosen', async () => {
    const { fixture, root, open, choices, picked } = mount();
    await open();
    expect(choices()).toHaveLength(9);
    choices()[6].click();
    fixture.detectChanges();
    expect(picked).toHaveBeenCalledExactlyOnceWith('#a78bfa');
    expect(root.querySelector('[role=menu]')).toBeNull();
  });

  it('marks the current color, and "none" removes it', async () => {
    const { dot, open, choices, picked } = mount('#5b9cf5');
    expect(dot.classList).toContain('colored');
    await open();
    expect(choices().filter((item) => item.getAttribute('aria-checked') === 'true'))
      .toEqual([choices()[5]]);
    choices()[8].click();
    expect(picked).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('closes on Escape and returns focus', async () => {
    const { fixture, root, dot, open } = mount();
    await open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role=menu]')).toBeNull();
    expect(document.activeElement).toBe(dot);
  });
});
