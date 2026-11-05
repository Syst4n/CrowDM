// Focused native WebView regression. Uses an isolated data directory and pipe.
// Run after the frontend and cargo release builds; requires tools dependencies.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const { chromium } = await import(process.env.CROWDM_PLAYWRIGHT || 'playwright-core');
const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'target', `oled-${Date.now()}`);
mkdirSync(out, { recursive: true });
const bundled = join(root, 'target/release/CrowDM.exe');
const executable = existsSync(bundled) ? bundled : join(root, 'target/release/crowdm-desktop.exe');
const app = spawn(executable, [], {
  env: { ...process.env, CROWDM_DATA_DIR: out, CROWDM_TEST_INSTANCE: `oled-${process.pid}`, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=19339' },
  stdio: 'ignore', windowsHide: true,
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, ok) => { if (!ok) throw new Error(name); console.log(`PASS ${name}`); };
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch('http://127.0.0.1:19339/json/version')).ok) break; } catch {}
    await delay(200);
  }
  browser = await chromium.connectOverCDP('http://127.0.0.1:19339');
  const main = browser.contexts()[0].pages()[0];
  const errors = [];
  main.on('pageerror', e => errors.push(e.message));
  const invoke = (command, args = {}) => main.evaluate(({command, args}) => window.__TAURI_INTERNALS__.invoke(command, args), {command, args});
  await main.getByRole('button', { name: 'Settings', exact: true }).waitFor();
  const initial = await invoke('get_settings');
  await invoke('save_settings', {settings: {...initial, appearance: {mode: 'light', palette: 'classic'}}});
  await main.getByRole('button', { name: 'Settings', exact: true }).click();
  await main.getByRole('button', { name: 'Appearance', exact: true }).click();
  const oled = main.getByRole('button', { name: 'OLED Black palette', exact: true });
  check('OLED preview stays black in light mode', await oled.evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(0, 0, 0)'));
  await oled.click();
  await main.waitForFunction(() => document.documentElement.dataset.palette === 'oled' && document.documentElement.dataset.theme === 'dark');
  const saved = await invoke('get_settings');
  check('native settings persist OLED and dark mode', saved.appearance.palette === 'oled' && saved.appearance.mode === 'dark');
  check('OLED surfaces are black and neutral', await main.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return s.getPropertyValue('--bg').trim() === '#000000' && s.getPropertyValue('--surface').trim() === '#000000' && s.getPropertyValue('--surface-2').trim() === '#101010';
  }));
  const colors = await main.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return ['--text', '--text-2', '--surface', '--accent', '--accent-text'].map(key => s.getPropertyValue(key).trim());
  });
  const lum = hex => {
    const c = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
    return .2126*c[0] + .7152*c[1] + .0722*c[2];
  };
  const contrast = (a,b) => (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  check('text and primary buttons meet AA contrast', contrast(colors[0],colors[2]) >= 4.5 && contrast(colors[1],colors[2]) >= 4.5 && contrast(colors[3],colors[4]) >= 4.5);
  await delay(300); // Let the existing theme transitions finish before capture.
  await main.screenshot({path: join(out, 'oled-appearance.png')});
  await main.reload();
  await main.waitForFunction(() => document.documentElement.dataset.palette === 'oled' && document.documentElement.dataset.theme === 'dark');
  await main.waitForFunction(() => getComputedStyle(document.querySelector('.btn.primary')).backgroundColor === 'rgb(188, 188, 188)');
  console.log('PASS OLED and neutral buttons survive reloading the app');
  await main.screenshot({path: join(out, 'oled-downloads.png')});
  check('no frontend errors', errors.length === 0);
  console.log(`Screenshots: ${out}`);
} finally {
  await browser?.close();
  app.kill();
}
