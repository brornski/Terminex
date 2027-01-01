import type { Terminal } from '@xterm/xterm';
import { primeTerminalWidths } from './terminal-widths';

describe('terminal glyph preparation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  function fixture() {
    const parent = document.createElement('div');
    parent.className = 'xterm-width-cache-measure-container';
    const sample = document.createElement('span');
    parent.appendChild(sample);
    document.body.appendChild(parent);
    const widths = new Float32Array(256).fill(-9999);
    widths[87] = 9;
    widths[32] = 6;
    const value = { _widthCache: { _flat: widths, _measureElements: [sample] } };
    const terminal = { _core: { _renderService: { _renderer: { value } } } } as unknown as Terminal;
    return { terminal, parent, sample, widths };
  }

  it('measures in one group, keeps known widths and leaves non-ASCII text to xterm', () => {
    const { terminal, parent, sample, widths } = fixture();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      expect(parent.children).toHaveLength(96);
      expect(this.textContent).toHaveLength(32);
      return 32 * (this.textContent?.startsWith('i') ? 7.25 : 9);
    });
    primeTerminalWidths(terminal);
    expect(parent.children).toHaveLength(1);
    expect(parent.firstChild).toBe(sample);
    expect(widths[32]).toBe(6);
    expect(widths[105]).toBe(7.25);
    expect(widths[126]).toBe(9);
    expect(widths[127]).toBe(-9999);
  });

  it('skips unknown renderers or an incompatible reference measurement', () => {
    const { terminal, widths, parent } = fixture();
    const previous = widths.slice();
    primeTerminalWidths({} as Terminal);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(32);
    primeTerminalWidths(terminal);
    expect(widths).toEqual(previous);
    expect(parent.children).toHaveLength(1);
  });
});
