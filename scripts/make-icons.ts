/**
 * Renders the app icon (src/ui/logo.ts) to public/icons with headless Chrome.
 *   npm run icons            (set CHROME=/path/to/chrome if it isn't google-chrome)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iconSvg } from '../src/ui/logo';

const chrome = process.env.CHROME ?? 'google-chrome';
const out = new URL('../public/icons/', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'baddy-icons-'));
for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]] as const) {
  const html = join(dir, `${size}.html`);
  writeFileSync(html, `<style>html,body{margin:0;overflow:hidden}svg{display:block;width:${size}px;height:${size}px}</style>${iconSvg()}`);
  execFileSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--window-size=${size},${size}`, `--screenshot=${join(out, name)}`, `file://${html}`], { stdio: 'ignore' });
  console.log(name);
}
