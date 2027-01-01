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

  it('keeps the active artwork until restart and resets to Lime', async () => {
    const current = new AppIconService();
    expect(current.active()).toBe('Lime');
    expect(current.options).toEqual(['Lime', 'Emerald', 'Marigold', 'Crimson', 'Amethyst', 'Graphite']);
    await current.select('Crimson');
    expect(current.pending()).toBe(true);
    expect(current.active()).toBe('Lime');
    const next = new AppIconService();
    expect(next.path(next.active())).toBe('terminex-crimson.png');
    expect(next.pending()).toBe(false);
    next.reset();
    expect(new AppIconService().selected()).toBe('Lime');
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
