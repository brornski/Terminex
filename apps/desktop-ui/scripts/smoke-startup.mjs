// Run after building desktop-ui. Intercept requests locally to exercise cold and failed starts.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { resolveBrowserExecutable } from './lib/browser-executable.mjs';

const dist = fileURLToPath(new URL('../dist/desktop-ui/browser/', import.meta.url));
const browser = await chromium.launch({ executablePath: resolveBrowserExecutable(), headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 620 } });
  const url = 'http://localhost:4200/';
  let mode = 'slow';
  const start = page.locator('#terminex-start');
  const retry = start.getByRole('button', { name: 'Try again' });
  const shell = page.locator('main.app-shell');
  page.setDefaultTimeout(10000);
  await page.route('**/*', async (route) => {
    const target = new URL(route.request().url());
    if (target.origin !== new URL(url).origin) return route.abort();
    const file = target.pathname.slice(1) || 'index.html';
    if (file.includes('/') || file.includes('\\')) return route.abort();
    if (mode === 'slow' && file.endsWith('.js')) return route.abort();
    // Fail the dynamic workbench import while keeping the real bootstrap error handler.
    if (mode === 'fail' && file.endsWith('.js') && !file.startsWith('main-')) {
      const referer = route.request().headers().referer ?? '';
      if (referer.includes('/main-')) return route.abort();
    }
    return route.fulfill({ path: join(dist, file) });
  });
  await page.clock.install();
  await page.goto(url);
  await start.waitFor();
  assert.equal(await start.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(13, 21, 30)');
  assert.equal(await start.locator('img').getAttribute('src'), 'terminex-white-crimson.png');
  await start.locator('img').evaluate(img => img.decode());
  assert.equal(await retry.isVisible(), false);
  if (process.env.TERMINEX_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.TERMINEX_SCREENSHOTS, 'startup.png') });
  }
  await page.clock.fastForward(16000);
  await retry.waitFor();
  await page.evaluate(() => localStorage.setItem('terminex.iconColor', 'White-Blue'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  assert.equal(await start.locator('img').getAttribute('src'), 'terminex-white-blue.png');
  assert.equal(await start.locator('.track').evaluate(el => getComputedStyle(el, '::before').animationName), 'none');
  await page.goto(url + '?window=floating-widget');
  assert.equal(await start.count(), 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgba(0, 0, 0, 0)');

  mode = 'fail';
  await page.goto(url);
  await start.locator('.failed').waitFor();
  if (process.env.TERMINEX_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.TERMINEX_SCREENSHOTS, 'retry.png') });
  }
  mode = 'normal';
  await retry.click();
  await shell.waitFor();
  assert.equal(await start.count(), 0);
  console.log('Passed dark startup, slow load, saved icon, reduced motion, transparent widget, failure and retry.');
} finally {
  await browser.close();
}
