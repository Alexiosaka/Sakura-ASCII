// Zooms des contours (session 6) : scène figée avec des pétales en vol, vue de départ (couronne devant les montagnes)
// et vue rasante (couronne et pétales devant le ciel), au jour, au couchant et la nuit. Captures entières ;
// les zooms ×2 au plus proche voisin sont découpés par tools/session6-sheets.py (régions « contours »).
//   node tools/contours-zoom.mjs <html> <dossier> <nom>
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [htmlArg, outArg, name = 'v'] = process.argv.slice(2);
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })).newPage();
await page.goto(pathToFileURL(path.resolve(htmlArg)).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.55; __sakura.autoQuality = false;
});
await page.waitForTimeout(3000);
for (const [view, polar] of [['depart', 78], ['ciel', 86]]) {
  for (const [m, day] of [['jour', 0.25], ['couchant', 0.5], ['nuit', 0.78]]) {
    await page.evaluate(([d, p]) => { __sakura.freeze(false); __sakura.view(20, p); __sakura.cycles.day = d; __sakura.petals.clear(); }, [day, polar]);
    await page.waitForTimeout(900);
    // pétales en vol : secousses de la couronne (mêmes clics pour toutes les versions), puis la scène est figée
    for (let i = 0; i < 6; i++) { await page.mouse.click(1600 * (0.36 + 0.06 * i), 900 * 0.33); await page.waitForTimeout(120); }
    await page.waitForTimeout(900);
    await page.evaluate(async () => { __sakura.freeze(true); for (let i = 0; i < 25; i++) await __sakura.nextFrame(); });
    await page.screenshot({ path: path.join(OUT, `${name}-${view}-${m}.png`) });
  }
}
await page.evaluate(() => __sakura.freeze(false));
await browser.close();
console.log('ok');
