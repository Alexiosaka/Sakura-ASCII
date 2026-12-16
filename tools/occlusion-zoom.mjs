// Zooms d'occlusion (session 7) : couronne devant les montagnes (vue de départ) et devant le ciel (vue rasante), de
// jour et au couchant, et en contre-jour (caméra tournée vers le soleil bas). Scène figée, sans pétales en vol
// (ils peuvent rester posés par-dessus le décor : ils ne disent rien de la transparence de la couronne).
// Captures entières 1600 × 900 ; les zooms ×3 au plus proche voisin sont découpés par tools/session7-sheets.py.
//   node tools/occlusion-zoom.mjs <html> <dossier> <nom>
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
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.autoQuality = false;
  __sakura.petalsEnabled = false; __sakura.petals.clear();
});
await page.waitForTimeout(3000);
const shots = [
  ['depart-jour', 0.25, 20, 78], ['depart-couchant', 0.5, 20, 78],
  ['ciel-jour', 0.25, 20, 86], ['ciel-couchant', 0.5, 20, 86],
  ['contrejour', 0.48, 'sun', 84],
  ['depart-nuit', 0.78, 20, 78], ['depart-aube', 0.01, 20, 78],
];
for (const [label, day, az, polar] of shots) {
  await page.evaluate(([d, a, p]) => {
    __sakura.freeze(false); __sakura.cycles.day = d; __sakura.petals.clear();
    __sakura.view(a === 'sun' ? __sakura.sunCameraAz() : a, p);
  }, [day, az, polar]);
  await page.waitForTimeout(2500);
  await page.evaluate(async () => { __sakura.freeze(true); for (let i = 0; i < 25; i++) await __sakura.nextFrame(); });
  await page.screenshot({ path: path.join(OUT, `${name}-${label}.png`) });
}
await page.evaluate(() => __sakura.freeze(false));
await browser.close();
console.log('ok');
