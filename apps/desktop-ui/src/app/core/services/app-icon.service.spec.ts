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

  it('keeps the active artwork until restart and resets to Circle Lime', async () => {
    const current = new AppIconService();
    expect(current.active()).toBe('Lime-Circle');
    expect(current.path(current.active())).toBe('terminex-lime-circle.png');
    expect(current.groups.map(group => group.shape)).toEqual(['Circle', 'Square']);
    await current.select('Crimson');
    expect(current.pending()).toBe(true);
    expect(current.active()).toBe('Lime-Circle');
    const next = new AppIconService();
    expect(next.path(next.active())).toBe('terminex-crimson.png');
    expect(next.pending()).toBe(false);
    next.reset();
    expect(new AppIconService().selected()).toBe('Lime-Circle');
  });

  it('restores every shape and color, including legacy bare color names', async () => {
    const service = new AppIconService();
    const ids = new Set<string>();
    for (const group of service.groups) {
      for (const icon of group.icons) {
        await service.select(icon.id);
        const next = new AppIconService();
        expect(next.active()).toBe(icon.id);
        expect(next.label(next.active())).toBe(group.shape + ' ' + icon.color);
        ids.add(icon.id);
      }
    }
    expect(ids.size).toBe(12);
    localStorage.setItem('terminex.iconColor', 'unknown');
    expect(new AppIconService().active()).toBe('Lime-Circle');
  });

  it('keeps the last saved choice if the desktop write fails', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    try {
      vi.mocked(invoke).mockResolvedValueOnce(['Lime', 'Emerald']).mockRejectedValueOnce(new Error());
      const current = new AppIconService();
      await vi.waitFor(() => expect(current.busy()).toBe(false));
      expect(current.active()).toBe('Lime');
      await current.select('Graphite');
      expect(invoke).toHaveBeenLastCalledWith('set_icon_color', { color: 'Graphite' });
      expect(current.error()).toContain('Could not save');
      expect(current.selected()).toBe('Emerald');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
