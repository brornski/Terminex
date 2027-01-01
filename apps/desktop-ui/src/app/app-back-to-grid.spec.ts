import type { Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './app';
import { AppStateService } from './core/services/app-state.service';
import { WorkspaceRepository } from './core/services/workspace.repository';
import type { WorkbenchDock } from './workbench/workbench-dock';

interface GridFlow {
  dock: WorkbenchDock;
  offGrid: Signal<boolean>;
  backToGrid(): void;
  changeLayout(mode: string): void;
  toggleTerminalFocus(id: string): void;
}

describe('back to grid', () => {
  let flow: GridFlow;
  let ids: string[];
  const panes = () => flow.dock.scene().panes.length;

  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.spyOn(App.prototype as unknown as { initialize(): Promise<void> }, 'initialize').mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [
      { provide: WorkspaceRepository, useValue: { save: vi.fn().mockResolvedValue(undefined) } },
    ] });
    TestBed.overrideComponent(App, { set: { template: '' } });
    await TestBed.compileComponents();
    flow = TestBed.createComponent(App).componentInstance as unknown as GridFlow;
    const state = TestBed.inject(AppStateService);
    await state.createWorkspace('Project', 'D:/project');
    ids = Array.from({ length: 5 }, () => state.createTerminal({ agentType: 'shell' })!.id);
    TestBed.tick();
    flow.dock.arrange('grid', undefined, 3, 2);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is not offered while the panes are side by side', () => {
    expect(panes()).toBe(5);
    expect(flow.offGrid()).toBe(false);
  });

  it('undoes a pane that was made big, in either of the two ways', () => {
    flow.toggleTerminalFocus(ids[1]);
    expect(flow.offGrid()).toBe(true);
    flow.backToGrid();
    expect([flow.offGrid(), panes()]).toEqual([false, 5]);

    flow.dock.zoom.set(true);
    expect([flow.offGrid(), panes()]).toEqual([true, 1]);
    flow.backToGrid();
    expect([flow.offGrid(), panes()]).toEqual([false, 5]);
  });

  it('undoes both at once, also over a single-pane layout', () => {
    flow.changeLayout('single');
    flow.toggleTerminalFocus(ids[2]);
    flow.dock.zoom.set(true);
    flow.backToGrid();
    expect([flow.offGrid(), panes()]).toEqual([false, 5]);
  });

  it('brings chosen columns back first, and makes them a grid on the next press', () => {
    flow.changeLayout('columns');
    flow.dock.zoom.set(true);
    flow.backToGrid();
    expect(flow.dock.layout().mode).toBe('columns');
    expect(flow.offGrid()).toBe(true);
    flow.backToGrid();
    expect([flow.offGrid(), panes()]).toEqual([false, 5]);
  });

  it('finds room for every pane when the saved grid was one cell', () => {
    flow.dock.arrange('single', undefined, 1, 1);
    flow.backToGrid();
    expect(panes()).toBe(5);
  });

  it('keeps an arrangement made by hand', () => {
    const [from, to] = flow.dock.keys();
    flow.dock.drop({ from, to, side: 'bottom' });
    const before = flow.dock.scene().panes.map((pane) => [pane.active, pane.width, pane.height]);
    flow.dock.zoom.set(true);
    flow.backToGrid();
    expect(flow.dock.scene().panes.map((pane) => [pane.active, pane.width, pane.height])).toEqual(before);
  });

  it('leaves panes that were minimized on purpose where they are', () => {
    for (const key of flow.dock.keys().slice(1)) flow.dock.minimize(key);
    expect(flow.offGrid()).toBe(false);
  });
});
