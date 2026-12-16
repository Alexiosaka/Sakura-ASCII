// Sonde de performance (non plafonnée, vsync coupée) : images rendues par seconde en 1080p, avec des
// éléments coupés un à un pour trouver ce qui coûte.  node tools/perf-probe.mjs [html] [jour]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const html = path.resolve(process.argv[2] || 'sakura-ascii.html');
const day = Number(process.argv[3] || 0.25);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await page.goto(pathToFileURL(html).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate((d) => { __sakura.afk = false; __sakura.finishGrowth(); __sakura.view(20, 75); __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = d; __sakura.autoQuality = false; __sakura.petalsEnabled = false; __sakura.petals.clear(); }, day);
await page.waitForTimeout(2500);
const fps = () => page.evaluate(async () => {
  const f0 = __sakura.stats.frames, t0 = performance.now();
  await new Promise((r) => setTimeout(r, 2500));
  return +(((__sakura.stats.frames - f0) / (performance.now() - t0)) * 1000).toFixed(1);
});
const res = { base: await fps() };
// pluie de pétales au maximum : la seule mesure non plafonnée fiable (au calme, Edge sans vsync bride vers 50 i/s)
await page.evaluate(() => { __sakura.petalsEnabled = true; });
for (let i = 0; i < 16; i++) { await page.mouse.click(1920 * (0.08 + 0.04 * (i % 4)), 1080 * 0.12); await page.waitForTimeout(150); }
res.pluie = await fps();
res.petales = await page.evaluate(() => __sakura.stats.petals);
await page.evaluate(() => { __sakura.petalsEnabled = false; __sakura.petals.clear(); });
// (seulement les interrupteurs marche / arrêt : pas les lectures ni les réglages à valeur)
const toggles = await page.evaluate(() => Object.keys(__sakura.debug || {}).filter((k) => !['stab', 'grille', 'fond', 'raysRuns'].includes(k) && typeof Object.getOwnPropertyDescriptor(__sakura.debug, k).value === 'function'));
for (const k of toggles) {
  await page.evaluate((k) => __sakura.debug[k](false), k);
  await page.waitForTimeout(300);
  res[`sans ${k}`] = await fps();
  await page.evaluate((k) => __sakura.debug[k](true), k);
}
console.log(JSON.stringify(res));
await browser.close();
