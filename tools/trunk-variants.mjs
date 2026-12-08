// Variantes de couleur du tronc, côte à côte : copies du HTML avec d'autres COLORS.wood/woodBark/woodLight,
// mêmes vues (départ jour, couchant, pied du tronc). Planche : python -I tools/trunk-sheet.py
//   node tools/trunk-variants.mjs [dossier]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const OUT = path.resolve(process.argv[2] || 'shots/session4/tronc-variantes');
fs.mkdirSync(OUT, { recursive: true });
const VARIANTS = {
  'brun-gris': { wood: '#6e6761', woodBark: '#4a4541', woodLight: '#9c9288' },
  'gris-acier': { wood: '#5f6672', woodBark: '#40454e', woodLight: '#8d95a3' },
  'avant': { wood: '#8d929b', woodBark: '#5c6069', woodLight: '#c3c7cf' },
};
const src = fs.readFileSync('sakura-ascii.html', 'utf8');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
for (const [name, cols] of Object.entries(VARIANTS)) {
  let html = src;
  for (const [k, v] of Object.entries(cols)) {
    const re = new RegExp(`(\\n\\s*${k}:\\s*)"#[0-9a-f]{6}"`, 'i');
    if (!re.test(html)) throw new Error(`${k} introuvable`);
    html = html.replace(re, `$1"${v}"`);
  }
  const f = path.join(os.tmpdir(), `sakura-tronc-${name}.html`);
  fs.writeFileSync(f, html);
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  await page.goto(pathToFileURL(f).href + '#seed=sakura');
  await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
  await page.evaluate(() => {
    __sakura.afk = false; __sakura.finishGrowth();
    document.getElementById('help').classList.add('hidden');
    const st = document.createElement('style');
    st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; transition: none !important; }';
    document.head.append(st);
    __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.petalsEnabled = false; __sakura.petals.clear();
  });
  for (const [view, day, clip] of [['jour', 0.25, null], ['couchant', 0.5, null], ['pied', 0.25, 'base']]) {
    await page.evaluate((d) => { __sakura.cycles.day = d; __sakura.view(20, 78); }, day);
    await page.waitForTimeout(1500);
    let c;
    if (clip) {
      const s = await page.evaluate(() => __sakura.screenOf(0, 1.2, 0));
      c = { x: Math.max(0, s.x - 320), y: Math.max(0, s.y - 200), width: 640, height: 400 };
    }
    await page.screenshot({ path: path.join(OUT, `${name}-${view}.png`), ...(c ? { clip: c } : {}) });
  }
  await page.context().close();
}
await browser.close();
console.log(OUT);
