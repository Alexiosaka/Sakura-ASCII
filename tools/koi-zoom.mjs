// Prototype session 6 : la vue de départ (1600×900, DPR 1, graine sakura, pleine floraison, cycles en pause,
// signature masquée, comme tests/compare.mjs), au jour, au couchant et la nuit, pour une variante de réglages.
// Les zooms (×2 au plus proche voisin, au pas de case du koi) sont découpés ensuite par tools/session6-sheets.py.
//
//   node tools/koi-zoom.mjs <html> <dossier> [--name A] [--set 'SHAPES.sdfDots=true,PAINT.strength=0.5']
//                                            [--moments jour,couchant,nuit]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeVariant, parseSets } from './variant-html.mjs';

const args = process.argv.slice(2);
const [htmlArg, outArg] = args;
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const name = opt('--name', 'variante');
const sets = parseSets(opt('--set', ''));
const MOMENTS = { jour: 0.25, couchant: 0.5, nuit: 0.78 };
const moments = opt('--moments', 'jour,couchant,nuit').split(',');
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
const html = makeVariant(path.resolve(htmlArg), sets, name);

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(pathToFileURL(html).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false;
  __sakura.finishGrowth();
  document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true;
  __sakura.cycles.bloom = 0.4;
  __sakura.cycles.day = 0.25;
  __sakura.petalsEnabled = false;
  __sakura.petals.clear();
  __sakura.autoQuality = false;
});
await page.waitForTimeout(3000); // le cadrage automatique s'est posé
const info = { name, sets, grid: await page.evaluate(() => ({ cols: __sakura.stats.cols, rows: __sakura.stats.rows })), shots: [] };
for (const m of moments) {
  await page.evaluate((d) => { __sakura.cycles.day = d; }, MOMENTS[m]);
  await page.waitForTimeout(900);
  const f = `${name}-${m}.png`;
  await page.screenshot({ path: path.join(OUT, f) });
  info.shots.push(f);
}
const msgs = await page.evaluate(() => document.getElementById('cfg-msg')?.textContent || '');
info.errors = errors;
info.configMessages = msgs;
fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(info, null, 1));
console.log(JSON.stringify(info));
await browser.close();
