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
  // Keep the application bundles offline. A stalled Angular boot must still
  // be able to reveal the loading screen on Windows, after the first paint.
  await page.addInitScript(() => {
    if (location.search !== '?paint-probe') return;
    Object.defineProperty(navigator, 'platform', { value: 'Win32' });
    window.__TAURI_INTERNALS__ = {
      invoke: async (name, args) => {
        if (name === 'set_startup_color') {
          window.startupColor = args.color;
          return;
        }
        window.probe = { name, painted: performance.getEntriesByName('first-contentful-paint').length > 0 };
      },
    };
  });
  await page.goto(url + '?paint-probe');
  await page.waitForFunction(() => window.probe);
  assert.deepEqual(await page.evaluate(() => window.probe), { name: 'startup_painted', painted: true });
  assert.equal(await start.evaluate(el => el.hasAttribute('data-awaiting-paint')), false);
  // Compare the inline palette with the real app, including the pre-upgrade
  // case where only localStorage knows the theme and the bundles are offline.
  const palette = () => page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return ['--surface-inset', '--surface-raised', '--accent', '--text'].map(key => style.getPropertyValue(key).trim());
  });
  for (const theme of ['tide', 'amber', 'iris', 'pine', 'black', 'constructor']) {
    await page.evaluate(theme => localStorage.setItem('termexo.appearance',
      JSON.stringify({ theme, useWorkspaceAccent: false })), theme);
    await page.goto(url + '?paint-probe');
    await page.waitForFunction(() => window.probe);
    const boot = await palette();
    if (theme === 'constructor') assert.equal(boot[0], '#0d151e');
    assert.equal(await page.evaluate(() => window.startupColor), boot[0]);
    assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), boot[0]);
    assert.equal(await start.evaluate(el => getComputedStyle(el).backgroundColor),
      await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor));
    mode = 'normal';
    await page.goto(url);
    await shell.waitFor();
    assert.deepEqual(await palette(), boot, theme);
    mode = 'slow';
  }
  await page.evaluate(() => localStorage.removeItem('termexo.appearance'));
  await page.clock.install();
  await page.goto(url);
  await start.waitFor();
  assert.equal(await start.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(13, 21, 30)');
  assert.equal(await start.locator('img').getAttribute('src'), 'terminex-graphite-circle.png');
  assert.equal(await page.locator('link[rel=icon]').getAttribute('href'), 'terminex-graphite-circle.png');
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
  // Verify the running CSS in a browser. The workspace must be usable throughout the fade.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    window.reveals = [];
    window.notices = [];
    if (location.search === '?unpainted') {
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') {
          document.querySelector('#terminex-start').dataset.awaitingPaint = '';
        }
      });
    }
    document.addEventListener('animationstart', event => {
      if (event.animationName.startsWith('terminex-notice-')) window.notices.push(event.animationName);
      if (event.animationName === 'terminex-reveal') {
        window.reveals.push([event.target.inert, getComputedStyle(event.target).pointerEvents]);
      }
    }, true);
  });
  // Opening a simulated shell exercises both the anchored menu and a real app notification.
  const notificationEffects = async () => {
    await page.getByTestId('new-terminal-menu').click();
    await page.locator('#new-terminal-options button[data-agent="shell"]').first().click();
    const toast = page.locator('.app-toast');
    await toast.waitFor({ state: 'visible' });
    await toast.waitFor({ state: 'detached' });
    return page.evaluate(() => window.notices);
  };
  await page.reload();
  await shell.waitFor();
  await start.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => window.reveals), [[true, 'none']]);
  assert.deepEqual(await notificationEffects(), ['terminex-notice-in', 'terminex-notice-out']);
  await page.goto(url + '?unpainted');
  await shell.waitFor();
  await start.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => window.reveals), []);
  await page.evaluate(() => localStorage.setItem('termexo.appearance', JSON.stringify({ motion: 'fast' })));
  await page.goto(url);
  await shell.waitFor();
  await start.waitFor({ state: 'detached' });
  assert.equal(await page.locator('html').getAttribute('data-motion'), 'fast');
  assert.deepEqual(await page.evaluate(() => window.reveals), []);
  assert.deepEqual(await notificationEffects(), []);
  console.log('Passed startup palettes, Windows paint handoff, notifications, dark startup, slow load, saved icon, reduced motion, transparent widget, failure, retry, Animation and Fast.');
} finally {
  await browser.close();
}
