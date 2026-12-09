// Diagnostic : position des paliers de la plaine et histogramme de son intensité (jour, couchant, nuit), caméra fixe.
//   node tools/plain-intensity.mjs <fichier.html>
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const html = process.argv[2];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(path.resolve(html)).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating');
await page.evaluate(() => { __sakura.afk = false; __sakura.finishGrowth(); __sakura.view(20, 78); Object.assign(__sakura.cycles, { paused: true, bloom: 0.4 }); __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false; });
await page.waitForTimeout(2500);
const lv = await page.evaluate(() => __sakura.rampLevels()[6]);
console.log('paliers plaine', lv.map((v) => v.toFixed(3)).join(' '), 'seuil 0|1 =', (lv[1] / 2).toFixed(3), 'seuil 1|2 =', ((lv[1] + lv[2]) / 2).toFixed(3));
for (const day of [0.25, 0.5, 0.78]) {
  const r = await page.evaluate(async (day) => {
    __sakura.cycles.day = day;
    for (let i = 0; i < 30; i++) await __sakura.nextFrame();
    const R = __sakura.readCells(), I = __sakura.readIntensityCells(), D = __sakura.readDepthCells();
    const h = new Array(20).fill(0); let n = 0;
    // cases de la bande plaine (22-40 m), toutes familles sauf ciel ; intensité de la plaine seulement
    for (let k = 0; k < I.length; k++) if (R.cat[k] === 6 && D[k] > 0) { h[Math.min(19, Math.floor(I[k] * 40))]++; n++; }
    return { n, h };
  }, day);
  console.log(`day ${day} : ${r.n} cases plaine ; histogramme intensité par pas de 0,025 :`, r.h.map((v, i) => `${(i * 0.025).toFixed(3)}:${v}`).filter((s) => !s.endsWith(':0')).join(' '));
}
await browser.close();
