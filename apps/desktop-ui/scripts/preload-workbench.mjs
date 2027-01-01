// Angular loads the workbench through a dynamic import after main.ts runs. On desktop
// we already know which window needs it. Start fetching that module and its static imports
// while the browser compiles main.ts, leaving the widget and remote-only views lazy.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = new URL('../dist/desktop-ui/', import.meta.url);
const { outputs } = JSON.parse(readFileSync(new URL('stats.json', dist), 'utf8'));
const page = fileURLToPath(new URL('browser/index.html', dist));
const html = readFileSync(page, 'utf8');
const workbench = Object.keys(outputs).find(file => outputs[file].inputs?.['src/app/app.ts']);
if (!workbench || !html.includes('</head>')) throw new Error('Cannot locate desktop workbench');

const modules = new Set();
function include(file) {
  if (modules.has(file) || !/^[\w-]+\.js$/.test(file) || !outputs[file]) return;
  modules.add(file);
  for (const entry of outputs[file].imports) {
    if (entry.kind === 'import-statement') include(entry.path);
  }
}
include(workbench);

const preload = '<script>if ("__TAURI_INTERNALS__" in window && !document.documentElement.classList.contains("floating-widget-window")) {' +
  'for (const href of ' + JSON.stringify([...modules]) + ') {' +
  'const link = document.createElement("link");link.rel = "modulepreload";link.href = href;document.head.append(link);' +
  '}}</script>';
if (!html.includes(preload)) writeFileSync(page, html.replace('</head>', preload + '</head>'));
console.log('Preloading ' + modules.size + ' desktop modules.');
