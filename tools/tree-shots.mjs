// L'arbre de près et de loin (session 7) : vue de départ à trois distances (proche, départ, dézoom maximal), de jour,
// au couchant et la nuit, scène figée, sans pétales en vol. Captures 1600 × 900.
//   node tools/tree-shots.mjs <html> <dossier> <nom> [--set 'k=v,…']
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeVariant, parseSets } from './variant-html.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const [htmlArg, outArg, name = 'v'] = args;
const html = opt('--set', '') ? makeVariant(path.resolve(htmlArg), parseSets(opt('--set', '')), name) : path.resolve(htmlArg);
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })).newPage();
await page.goto(pathToFileURL(html).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.autoQuality = false;
  __sakura.petalsEnabled = false; __sakura.petals.clear();
});
await page.waitForTimeout(2500);
for (const [m, day] of [['jour', 0.25], ['couchant', 0.5], ['nuit', 0.78]]) {
  for (const [z, zoom] of [['proche', 0.6], ['depart', 1], ['loin', 1.4]]) {
    await page.evaluate(([d, zz]) => { __sakura.freeze(false); __sakura.cycles.day = d; __sakura.view(20, 76, zz); }, [day, zoom]);
    await page.waitForTimeout(2200);
    await page.evaluate(async () => { __sakura.freeze(true); for (let i = 0; i < 20; i++) await __sakura.nextFrame(); });
    await page.screenshot({ path: path.join(OUT, `${name}-${m}-${z}.png`) });
  }
}
await page.evaluate(() => __sakura.freeze(false));
await browser.close();
console.log('ok');
