// Diagnostic : quelles cases du masque « tronc » changent, et comment (60 images).
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(path.join(root, 'sakura-ascii.html')).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating');
await page.evaluate(() => {
  __sakura.finishGrowth(); __sakura.view(20, 75); __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.25;
  __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
});
await page.waitForTimeout(3500);
const out = await page.evaluate(async () => {
  const R = __sakura.readCells();
  const { cols, rows } = R;
  const tn = __sakura.tree.data.nodes.filter((n) => n.kind === 0 && n.path < 0.9);
  const axis = new Map();
  for (const n of tn) { const c = __sakura.cellOf(...n.p); axis.set(c.row, c.col); }
  const cells = [];
  for (const [r, ac] of axis) for (let c = ac - 3; c <= ac + 3; c++) {
    const i = r * cols + c;
    if (R.glyph[i] && R.cat[i] === 1) cells.push({ r, c, i, seq: [] });
  }
  for (let f = 0; f < 60; f++) {
    await new Promise((res) => requestAnimationFrame(res));
    const C = __sakura.readCells();
    for (const x of cells) x.seq.push(`${C.glyph[x.i]}/${C.cat[x.i]}`);
  }
  return {
    axis: [...axis.entries()],
    moving: cells.filter((x) => new Set(x.seq).size > 1).map((x) => ({ r: x.r, c: x.c, seq: x.seq.slice(0, 24).join(' ') })),
    still: cells.filter((x) => new Set(x.seq).size === 1).length,
  };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
