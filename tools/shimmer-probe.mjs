// Scintillement de la couronne (session 7 bis) : caméra fixe, vent en marche, 40 images successives de la couronne ;
// écart moyen d'une image à la suivante (niveaux 0–255) et part des pixels qui changent de plus de 24 niveaux.
// Aussi en rotation AFK (le contenu glisse : écart par rapport à l'image précédente, plus grand par nature).
//   node tools/shimmer-probe.mjs <html> [--set 'k=v,…'] [--day 0.25]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeVariant, parseSets } from './variant-html.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const html = makeVariant(path.resolve(args[0]), parseSets(opt('--set', '')), 'scint');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })).newPage();
await page.goto(pathToFileURL(html).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate((d) => {
  __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = d; __sakura.autoQuality = false;
  __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.view(20, 76);
}, +opt('--day', '0.25'));
await page.waitForTimeout(3000);
const clip = { x: 600, y: 160, width: 420, height: 260 };
async function series(label) {
  const res = await page.evaluate(async (c) => {
    const frames = [];
    const cv = document.getElementById('view');
    return null;
  }, clip);
  const shots = [];
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => __sakura.nextFrame());
    shots.push((await page.screenshot({ clip })).toString('base64'));
  }
  const r = await page.evaluate(async (shots) => {
    const dec = async (b) => { const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()); const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext('2d'); g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height).data; };
    let prev = null, sum = 0, n = 0, big = 0;
    for (const b of shots) {
      const d = await dec(b);
      if (prev) for (let k = 0; k < d.length; k += 4) {
        const l = 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2], lp = 0.2126 * prev[k] + 0.7152 * prev[k + 1] + 0.0722 * prev[k + 2];
        const e = Math.abs(l - lp); sum += e; n++; if (e > 24) big++;
      }
      prev = d;
    }
    return { mean: sum / n, big: (100 * big) / n };
  }, shots);
  console.log(`${label.padEnd(22)} écart moyen ${r.mean.toFixed(2)} niveaux, pixels > 24 : ${r.big.toFixed(2)} %`);
}
await series('caméra fixe, vent');
await page.evaluate(() => { __sakura.afk = true; __sakura.afkFixedDt = 0; __sakura.setManualAfk(true); });
await page.waitForTimeout(3500);
await series('rotation AFK');
await browser.close();
