// Séquence du coucher de soleil (session 7) : vue de départ, scène figée, une capture par moment du cycle.
//   node tools/sunset-seq.mjs <html> <dossier> <nom> [jours séparés par des virgules]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [htmlArg, outArg, name = 'v', daysArg = '0.44,0.47,0.5,0.52,0.54,0.56,0.58'] = process.argv.slice(2);
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(path.resolve(htmlArg)).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.autoQuality = false;
  __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.view(20, 78);
});
await page.waitForTimeout(2500);
for (const d of daysArg.split(',').map(Number)) {
  await page.evaluate(async (d) => { __sakura.cycles.day = d; for (let i = 0; i < 20; i++) await __sakura.nextFrame(); }, d);
  await page.screenshot({ path: path.join(OUT, `${name}-${d.toFixed(2)}.png`) });
}
await browser.close();
console.log('ok');
