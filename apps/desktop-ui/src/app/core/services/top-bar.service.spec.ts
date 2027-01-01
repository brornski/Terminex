import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { AppearancePanelComponent } from '../../dialogs/appearance-panel';
import { TerminalToolbarComponent } from '../../terminal/terminal-toolbar';
import { TOP_BAR_ITEMS, TopBarService } from './top-bar.service';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

const shown = (bar: TopBarService) => TOP_BAR_ITEMS.filter((item) => bar.shows(item));
const again = () => {
  TestBed.resetTestingModule();
  return TestBed.inject(TopBarService);
};

it('starts with New, usage, work center and the work status button only', () => {
  const bar = TestBed.inject(TopBarService);
  expect(shown(bar)).toEqual(['new', 'usage', 'workCenter', 'workStatus']);
  bar.setCollapsed(false);
  expect(shown(bar)).toEqual([...TOP_BAR_ITEMS]);
});

it('remembers what was kept, and starts fresh from a damaged choice', () => {
  const bar = TestBed.inject(TopBarService);
  bar.setKept('layout', true);
  bar.setKept('usage', false);
  expect(shown(again())).toEqual(['new', 'layout', 'workCenter', 'workStatus']);
  localStorage.setItem('termexo.topBar', '{"collapsed":true,"kept":["layout","gone"]}');
  expect(shown(again())).toEqual(['layout']);
  for (const bad of ['{', 'null', '{"collapsed":"yes","kept":[]}', '{"collapsed":true}']) {
    localStorage.setItem('termexo.topBar', bad);
    expect(shown(again())).toEqual(['new', 'usage', 'workCenter', 'workStatus']);
  }
});

it('is chosen in the appearance settings', () => {
  const fixture = TestBed.createComponent(AppearancePanelComponent);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const bar = TestBed.inject(TopBarService);
  const files = root.querySelector<HTMLInputElement>('[data-top-bar-item="files"]')!;
  expect(files.checked).toBe(false);
  files.click();
  expect(bar.shows('files')).toBe(true);
  root.querySelector<HTMLInputElement>('[data-testid="top-bar-collapsed"]')!.click();
  expect(bar.collapsed()).toBe(false);
  root.querySelector<HTMLButtonElement>('header button')!.click();
  expect([bar.collapsed(), bar.keeps('files')]).toEqual([true, false]);
});

it('hides the grid and the tools apart, and shows the tools button while its panel is open', () => {
  const fixture = TestBed.createComponent(TerminalToolbarComponent);
  const set = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };
  set({ visibleCount: 1, visibleLimit: 4, terminalCount: 2, layout: 'grid', gridColumns: 2, gridRows: 2, fontSize: 14 });
  const root: HTMLElement = fixture.nativeElement;
  const tools = root.querySelector<HTMLElement>('[data-testid="terminal-tools-toggle"]')!;
  const state = () => [!!root.querySelector('.inline-layout-switcher'), !tools.classList.contains('bar-hidden'), !root.classList.contains('bar-hidden')];
  expect(state()).toEqual([true, true, true]);
  set({ showTools: false });
  expect(state()).toEqual([true, false, true]);
  root.querySelector<HTMLButtonElement>('.has-grid-size')!.click();
  fixture.detectChanges();
  expect(state()).toEqual([true, true, true]);
  root.querySelector<HTMLButtonElement>('.has-grid-size')!.click();
  set({ showLayout: false });
  expect(state()).toEqual([false, false, false]);
});
