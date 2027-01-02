// Copying an older ICO over the current one can leave Windows resources cached by Cargo.
import { readFileSync } from 'node:fs';

const icon = readFileSync(new URL('../src-tauri/icons/icon.ico', import.meta.url));
const favicon = readFileSync(new URL('../apps/desktop-ui/public/favicon.ico', import.meta.url));
const exe = readFileSync(new URL('../src-tauri/target/release/termexo.exe', import.meta.url));

if (!icon.equals(favicon)) throw new Error('The favicon and the Windows icon differ.');
const defaultPng = readFileSync(new URL('../apps/desktop-ui/public/terminex-graphite-circle.png', import.meta.url));
const packagedPng = readFileSync(new URL('../src-tauri/icons/128x128.png', import.meta.url));
if (!packagedPng.equals(defaultPng)) throw new Error('The packaged icon must match Graphite Circle.');
const count = icon.readUInt16LE(4);
if (icon.readUInt32LE(0) !== 0x00010000 || !count) throw new Error('Invalid Windows icon.');

// Windows stores each ICO frame separately. Check every size, including the taskbar sizes.
for (let i = 0; i < count; i++) {
  const entry = 6 + i * 16;
  const size = icon.readUInt8(entry) || 256;
  const length = icon.readUInt32LE(entry + 8);
  const offset = icon.readUInt32LE(entry + 12);
  if (!length || offset + length > icon.length || !exe.includes(icon.subarray(offset, offset + length))) {
    throw new Error(`The executable is missing the current ${size}px icon. Rebuild Windows resources before packaging.`);
  }
}
console.log(`Verified all ${count} Windows icon sizes.`);

// Referencing the archive table from two Rust modules must not duplicate 13 MB of assets.
for (const file of ['Terminex-12-Icons.zip', 'Terminex-Circle-Icons.zip', 'Terminex-Colors.zip']) {
  const archive = readFileSync(new URL('../src-tauri/icons/' + file, import.meta.url));
  const first = exe.indexOf(archive);
  if (first < 0 || first !== exe.lastIndexOf(archive)) {
    throw new Error('Expected one embedded copy of ' + file);
  }
}
console.log('Verified one embedded copy of each icon pack.');
