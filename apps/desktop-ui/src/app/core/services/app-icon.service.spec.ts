import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { AppIconService } from './app-icon.service';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

describe('Terminex icon color', () => {
  beforeEach(() => {
    localStorage.removeItem('terminex.iconColor');
    vi.unstubAllGlobals();
    vi.mocked(invoke).mockReset();
  });

  it('keeps the active artwork until restart and resets to the silver Graphite circle', async () => {
    const current = new AppIconService();
    expect(current.active()).toBe('Graphite-Circle');
    expect(current.path(current.active())).toBe('terminex-graphite-circle.png');
    expect(current.legacySelected()).toBe(true);
    expect(current.label(current.active())).toBe('Legacy Circle Graphite');
    expect(current.legacyGroups.map(group => group.shape)).toEqual(['Circle', 'Square']);
    expect(await current.select('Crimson')).toBe(true);
    expect(current.pending()).toBe(true);
    expect(current.active()).toBe('Graphite-Circle');
    const next = new AppIconService();
    expect(next.path(next.active())).toBe('terminex-crimson.png');
    expect(next.pending()).toBe(false);
    expect(await next.reset()).toBe(true);
    expect(new AppIconService().selected()).toBe('Graphite-Circle');
  });

  it('only requests a restart when a new saved choice differs from the running icon', async () => {
    const current = new AppIconService();
    expect(await current.select('Graphite-Circle')).toBe(false);
    expect(await current.select('Lime-Circle')).toBe(true);
    expect(await current.select('Lime-Circle')).toBe(false);
    expect(await current.select('Graphite-Circle')).toBe(false);
    expect(current.pending()).toBe(false);
    expect(await current.reset()).toBe(false);
  });

  it('restores every shape and color, including legacy bare color names', async () => {
    const service = new AppIconService();
    const ids = new Set<string>();
    for (const icon of service.icons) {
      await service.select(icon.id);
      const next = new AppIconService();
      expect(next.active()).toBe(icon.id);
      expect(next.label(next.active())).toBe(icon.color);
      expect(next.legacySelected()).toBe(false);
      ids.add(icon.id);
    }
    expect(ids.size).toBe(12);
    for (const group of service.legacyGroups) {
      for (const icon of group.icons) {
        await service.select(icon.id);
        const next = new AppIconService();
        expect(next.active()).toBe(icon.id);
        expect(next.label(next.active())).toBe('Legacy ' + group.shape + ' ' + icon.color);
        expect(next.legacySelected()).toBe(true);
        ids.add(icon.id);
      }
    }
    expect(ids.size).toBe(24);
    localStorage.setItem('terminex.iconColor', 'unknown');
    expect(new AppIconService().active()).toBe('Graphite-Circle');
  });

  it('caches the next launch icon only after a successful desktop save', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    try {
      vi.mocked(invoke).mockResolvedValueOnce(['Lime', 'Emerald']).mockResolvedValueOnce(undefined);
      const current = new AppIconService();
      await vi.waitFor(() => expect(current.busy()).toBe(false));
      expect(localStorage.getItem('terminex.iconColor')).toBe('Emerald');
      await current.select('Amethyst-Circle');
      expect(localStorage.getItem('terminex.iconColor')).toBe('Amethyst-Circle');
      expect(current.active()).toBe('Lime');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps native changes when the startup cache cannot be written', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    try {
      vi.mocked(invoke).mockResolvedValueOnce(['Lime', 'Lime']).mockResolvedValueOnce(undefined);
      const current = new AppIconService();
      await vi.waitFor(() => expect(current.busy()).toBe(false));
      expect(await current.select('Amethyst-Circle')).toBe(true);
      expect(current.selected()).toBe('Amethyst-Circle');
      expect(current.error()).toBe('');
    } finally {
      write.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('keeps the last saved choice if the desktop write fails', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    try {
      vi.mocked(invoke).mockResolvedValueOnce(['Lime', 'Emerald']).mockRejectedValueOnce(new Error());
      const current = new AppIconService();
      await vi.waitFor(() => expect(current.busy()).toBe(false));
      expect(current.active()).toBe('Lime');
      expect(await current.select('Graphite')).toBe(false);
      expect(invoke).toHaveBeenLastCalledWith('set_icon_color', { color: 'Graphite' });
      expect(current.error()).toContain('Could not save');
      expect(current.selected()).toBe('Emerald');
      expect(localStorage.getItem('terminex.iconColor')).toBe('Emerald');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
