// Copying an older ICO over the current one can leave Windows resources cached by Cargo.
import { readFileSync } from 'node:fs';

const icon = readFileSync(new URL('../src-tauri/icons/icon.ico', import.meta.url));
const favicon = readFileSync(new URL('../apps/desktop-ui/public/favicon.ico', import.meta.url));
const exe = readFileSync(new URL('../src-tauri/target/release/termexo.exe', import.meta.url));

if (!icon.equals(favicon)) throw new Error('The favicon and the Windows icon differ.');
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
