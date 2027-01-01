import type { Terminal } from '@xterm/xterm';

// xterm 6's DOM renderer measures each new glyph with a separate layout read.
// Prime the regular ASCII range with the same measuring element and repetition
// count in one layout. Leave variants and other scripts to xterm. Its own
// invalidation still applies on font, zoom and renderer changes.
type DomRenderer = {
  _widthCache?: { _flat?: Float32Array; _measureElements?: HTMLSpanElement[] };
};

export function primeTerminalWidths(terminal: Terminal): void {
  // This optimization is optional. Other renderers and xterm versions that
  // do not expose this cache must continue using the normal measurement path.
  const core = (terminal as unknown as {
    _core?: { _renderService?: { _renderer?: { value?: DomRenderer } } };
  })._core;
  const cache = core?._renderService?._renderer?.value?._widthCache;
  const widths = cache?._flat;
  const sample = cache?._measureElements?.[0];
  const parent = sample?.parentElement;
  if (!(widths instanceof Float32Array) || widths.length !== 256 ||
      !sample || !parent?.classList.contains('xterm-width-cache-measure-container') ||
      !parent.isConnected || widths[87] <= 0) return;

  const probes: HTMLSpanElement[] = [];
  const fragment = document.createDocumentFragment();
  for (let code = 32; code < 127; ++code) {
    const probe = sample.cloneNode(false) as HTMLSpanElement;
    probe.textContent = String.fromCharCode(code).repeat(32);
    fragment.appendChild(probe);
    probes.push(probe);
  }
  parent.appendChild(fragment);
  try {
    const values = probes.map(el => el.offsetWidth / 32);
    // Check against xterm's own reference glyph before touching unmeasured entries.
    if (values[87 - 32] !== widths[87]) return;
    values.forEach((value, index) => {
      if (widths[index + 32] === -9999 && value > 0) widths[index + 32] = value;
    });
  } finally {
    for (const probe of probes) probe.remove();
  }
}
