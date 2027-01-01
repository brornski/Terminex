import { createAppThemePalette, mixThemeColor, THEME_PRESETS } from './theme-palette';

describe('theme palette', () => {
  it('creates tinted dark application surfaces from the workspace color', () => {
    const green = createAppThemePalette('#58c7a0');
    const blue = createAppThemePalette('#68a9e8');

    expect(green.accent).toBe(THEME_PRESETS.tide.accent);
    expect(blue.accent).toBe('#68a9e8');
    expect(blue.surface0).not.toBe(green.surface0);
    expect(blue.sidebar).not.toBe(green.sidebar);
  });

  it('normalizes invalid colors and clamps mix ratios', () => {
    expect(createAppThemePalette('invalid').accent).toBe(THEME_PRESETS.tide.accent);
    expect(mixThemeColor('#000000', '#ffffff', -1)).toBe('#000000');
    expect(mixThemeColor('#000000', '#ffffff', 2)).toBe('#ffffff');
  });

  it('uses the chosen palette for legacy default workspaces and lifts unreadable custom accents', () => {
    expect(createAppThemePalette('#58c7a0', 'iris').accent).toBe(THEME_PRESETS.iris.accent);
    expect(createAppThemePalette('#000000', 'iris').accent).not.toBe('#000000');
  });

  it('has a black theme without any color of its own', () => {
    const black = createAppThemePalette(undefined, 'black');
    expect(black.surfaceInset).toBe('#000000');
    for (const color of Object.values(black)) {
      expect([color.slice(1, 3), color.slice(3, 5), color.slice(5)]).toEqual(Array(3).fill(color.slice(1, 3)));
    }
  });
});
