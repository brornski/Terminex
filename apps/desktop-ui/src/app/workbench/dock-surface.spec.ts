import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import type { DockSource } from './dock-layout';
import { DockSurfaceComponent } from './dock-surface';
import { type DockTab, WorkbenchDock } from './workbench-dock';

const item = (key: string, more: Partial<DockTab> = {}): DockTab => ({
  key, label: key, kind: 'terminal', icon: 'brand-claude', title: key, paneId: key + '-pane',
  pinned: false, ...more,
});

describe('DockSurfaceComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function mount(remote = false) {
    TestBed.inject(I18nService).setPreference('en');
    const source = signal<DockSource>({
      workspace: 'test', keys: ['one', 'two'], selected: 'one', mode: 'columns', rows: 1, columns: 2,
      legacyPins: [],
    });
    const dock = TestBed.runInInjectionContext(
      () => new WorkbenchDock(source, () => false, () => false),
    );
    const fixture = TestBed.createComponent(DockSurfaceComponent);
    fixture.componentRef.setInput('dock', dock);
    fixture.componentRef.setInput('remote', remote);
    fixture.componentRef.setInput('tabs', [
      item('one', { color: '#a78bfa', phone: true }), item('two'),
    ]);
    const action = vi.fn();
    const colored = vi.fn();
    fixture.componentInstance.action.subscribe(action);
    fixture.componentInstance.colored.subscribe(colored);
    fixture.detectChanges();
    const bars = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.pane-frame')];
    const button = (pane: number, id: string) =>
      bars()[pane].querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    return { fixture, bars, button, action, colored };
  }

  it('shows only the name until the controls are asked for, and remembers the choice', () => {
    const { fixture, bars, button, action } = mount();
    expect(bars()).toHaveLength(2);
    expect(bars()[0].querySelector('.pane-bar')!.classList).toContain('compact');
    const toggle = button(1, 'pane-controls-toggle')!;
    expect(toggle.title).toBe('Show status, approval and model');
    toggle.click();
    expect(action).toHaveBeenCalledExactlyOnceWith({ key: 'two', action: 'controls' });

    fixture.componentInstance['controls'].toggle();
    fixture.detectChanges();
    expect(bars()[0].querySelector('.pane-bar')!.classList).not.toContain('compact');
    expect(localStorage.getItem('termexo.paneControls')).toBe('shown');
  });

  it('puts the color on the pane and lets it be picked from the bar', () => {
    const { bars, colored } = mount();
    expect(bars()[0].classList).toContain('has-color');
    expect(bars()[0].style.getPropertyValue('--pane-color')).toBe('#a78bfa');
    expect(bars()[1].classList).not.toContain('has-color');
    bars()[1].querySelector<HTMLButtonElement>('app-pane-color-menu button')!.click();
    TestBed.tick();
    bars()[1].querySelectorAll<HTMLButtonElement>('[role=menuitemradio]')[5].click();
    expect(colored).toHaveBeenCalledExactlyOnceWith({ key: 'two', color: '#5b9cf5' });
  });

  it('offers the phone only where the conversation can be opened there', () => {
    const { button, action } = mount();
    expect(button(1, 'pane-phone')).toBeNull();
    button(0, 'pane-phone')!.click();
    expect(action).toHaveBeenCalledExactlyOnceWith({ key: 'one', action: 'phone' });
  });

  it('leaves a remote page as it was', () => {
    const { bars, button } = mount(true);
    expect(bars()[0].querySelector('.pane-bar')!.classList).not.toContain('compact');
    expect(button(0, 'pane-controls-toggle')).toBeNull();
    expect(bars()[0].querySelector('app-pane-color-menu')).toBeNull();
  });

  it('has a minimize button on every pane, but not on a remote page', () => {
    const { button, action } = mount();
    expect(button(1, 'pane-minimize')!.title).toBe('Minimize pane');
    button(1, 'pane-minimize')!.click();
    expect(action).toHaveBeenCalledExactlyOnceWith({ key: 'two', action: 'minimize' });
    TestBed.resetTestingModule();
    expect(mount(true).button(1, 'pane-minimize')).toBeNull();
  });
});
