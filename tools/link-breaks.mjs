// Diagnostic : part des cases sans lien avec l'image précédente (décision neuve) par famille, et part des
// cases qui changent de glyphe selon qu'elles sont liées ou non, pendant la rotation AFK à pas fixe.
//   node tools/link-breaks.mjs <fichier.html> [jour,couchant,nuit]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [html, which = 'jour,couchant,nuit'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(path.resolve(html)).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating');
await page.evaluate(() => { __sakura.afk = false; __sakura.finishGrowth(); __sakura.view(20, 78); Object.assign(__sakura.cycles, { paused: true, bloom: 0.4 }); __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false; });
await page.waitForTimeout(2500);
const DAYS = { jour: 0.25, couchant: 0.5, nuit: 0.78 };
for (const name of which.split(',')) {
  const r = await page.evaluate(async (day) => {
    __sakura.cycles.day = day; __sakura.afk = true; __sakura.afkFixedDt = 1 / 60; __sakura.setManualAfk(true);
    await new Promise((res) => setTimeout(res, 4500));
    const fam = ['fleurs', 'bois', 'herbe', 'ciel', 'roche', 'tapis', 'plaine', 'brume', 'nuages'];
    const st = fam.map(() => ({ n: 0, fresh: 0, freshInk: 0, inked: 0 }));
    for (let f = 0; f < 120; f++) {
      await __sakura.nextFrame();
      const R = __sakura.readCells(), C = __sakura.readCoverCells();
      for (let k = 0; k < R.glyph.length; k++) {
        const s = st[R.cat[k]]; if (!s) continue;
        if (C.own[k] < 0.02) continue; // famille absente de la case
        s.n++; if (!C.linked[k]) s.fresh++;
        if (R.glyph[k]) { s.inked++; if (!C.linked[k]) s.freshInk++; }
      }
    }
    __sakura.setManualAfk(false); __sakura.afkFixedDt = 0; __sakura.afk = false;
    const out = {};
    fam.forEach((nm, i) => { const s = st[i]; if (s.n > 600) out[nm] = `${(100 * s.fresh / s.n).toFixed(1)} % neuves (encrées : ${s.inked ? (100 * s.freshInk / s.inked).toFixed(1) : '-'} %), ${Math.round(s.n / 120)} cases`; });
    return out;
  }, DAYS[name]);
  console.log(name, JSON.stringify(r, null, 1));
}
await browser.close();
