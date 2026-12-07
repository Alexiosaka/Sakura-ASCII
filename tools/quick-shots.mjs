// Captures rapides pour régler le paysage et le sol (mêmes conditions que tests/compare.mjs).
//   node tools/quick-shots.mjs <fichier.html> <dossier> [graine]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [htmlArg, outArg, seed = 'sakura'] = process.argv.slice(2);
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
let browser;
for (const channel of ['msedge', 'chrome']) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] }); break; } catch { /* suivant */ }
}
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(pathToFileURL(path.resolve(htmlArg)).href + '#seed=' + seed);
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; __sakura.finishGrowth();
  const st = document.createElement('style');
  st.textContent = '.hud, #regrow, #afk, #signature { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.25;
  __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
});
await page.waitForTimeout(3000);
const shot = (n) => page.screenshot({ path: path.join(OUT, n) });
const view = async (az, polar, zoom = 1) => { await page.evaluate(([a, p, z]) => __sakura.view(a, p, z), [az, polar, zoom]); await page.waitForTimeout(700); };
await shot('12-vue-depart-jour.png');
// densité par bande de 10 % de hauteur (du haut vers le bas) : % de cases encrées, herbe (2) et paysage (4),
// et répartition des glyphes d'herbe dans les 25 % du bas
const geo = await page.evaluate(() => {
  const R = __sakura.readCells();
  const bands = [];
  for (let b = 0; b < 10; b++) {
    let n = 0, grass = 0, land = 0, gink = 0;
    for (let r = Math.floor(R.rows * (1 - (b + 1) / 10)); r < Math.floor(R.rows * (1 - b / 10)); r++) for (let c = 0; c < R.cols; c++) {
      const k = r * R.cols + c; n++;
      if (R.cat[k] === 2) { grass++; if (R.glyph[k]) gink++; }
      if (R.cat[k] === 4 && R.glyph[k]) land++;
    }
    bands.push(`${b}:herbe ${(100 * gink / Math.max(1, grass)).toFixed(0)}%/${(100 * grass / n).toFixed(0)} pays ${(100 * land / n).toFixed(0)}%`);
  }
  const hist = {};
  for (let r = 0; r < Math.floor(R.rows * 0.25); r++) for (let c = 0; c < R.cols; c++) { const k = r * R.cols + c; if (R.cat[k] === 2) { const ch = R.glyph[k] ? R.chars[R.glyph[k] - 1] : '_'; hist[ch] = (hist[ch] || 0) + 1; } }
  return { bands, hist };
});
await view(20, 62); await shot('05-sol-plongee.png');
await view(20, 84); await shot('05-sol-rasant.png');
for (const az of [20, 110, 200]) { await view(az, 82); await shot(`06-paysage-${az}.png`); }
await page.evaluate(() => { __sakura.cycles.day = 0.78; }); await view(20, 78); await shot('08-nuit.png');
await page.evaluate(() => { __sakura.cycles.day = 0.5; }); await view(110, 82); await shot('06-paysage-110-crepuscule.png');
console.log(JSON.stringify({ geo, errors }));
await browser.close();
