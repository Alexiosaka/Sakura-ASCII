// Mesure du « fourmillement » : part des cases encrées qui changent de caractère en 1 s, par catégorie.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(path.join(root, 'sakura-ascii.html')).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating');
await page.evaluate(() => { __sakura.finishGrowth(); __sakura.view(20, 75); __sakura.cycles.paused = true; });
await page.waitForTimeout(800);
const r = await page.evaluate(async () => {
  const names = ['fleurs', 'bois', 'sol', 'lumières'];
  const a = __sakura.readCells();
  await new Promise((res) => setTimeout(res, 1000));
  const b = __sakura.readCells();
  const out = {};
  for (let i = 0; i < a.glyph.length; i++) {
    if (!a.glyph[i] && !b.glyph[i]) continue;
    const n = names[a.glyph[i] ? a.cat[i] : b.cat[i]];
    out[n] ??= { ink: 0, changed: 0 };
    out[n].ink++;
    if (a.glyph[i] !== b.glyph[i]) out[n].changed++;
  }
  for (const k in out) out[k].pct = +(100 * out[k].changed / out[k].ink).toFixed(1);
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
