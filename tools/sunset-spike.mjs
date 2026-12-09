// Pic d'image au début du couchant : page neuve, vue de la mesure de perf (1080p), jour puis couchant,
// temps de chaque image autour du passage, et image où la passe des rayons tourne pour la première fois.
//   node tools/sunset-spike.mjs [--html f] [--runs 3] [--rain]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const html = args.includes('--html') ? path.resolve(args[args.indexOf('--html') + 1]) : path.join(root, 'sakura-ascii.html');
const runs = args.includes('--runs') ? +args[args.indexOf('--runs') + 1] : 3;
const rain = args.includes('--rain');

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const all = [];
for (let r = 0; r < runs; r++) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(html).href + '#seed=sakura');
  await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
  await page.evaluate(() => { __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden'); });
  await page.waitForTimeout(600);
  await page.evaluate(() => { __sakura.view(20, 75); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.cycles.day = 0.25; __sakura.autoQuality = false; });
  if (rain) {
    const vp = page.viewportSize();
    for (let i = 0; i < 16; i++) { await page.mouse.click(vp.width * (0.08 + 0.04 * (i % 4)), vp.height * 0.12); await page.waitForTimeout(150); }
  }
  await page.waitForTimeout(1000);
  const res = await page.evaluate(async ({ phases }) => {
    const out = [];
    let last = performance.now();
    for (const [day, frames] of phases) {
      __sakura.cycles.day = day;
      for (let i = 0; i < frames; i++) {
        await new Promise((res) => requestAnimationFrame(res));
        const now = performance.now();
        out.push({ day, dt: now - last, rays: __sakura.debug.raysRuns });
        last = now;
      }
    }
    return out;
  }, { phases: [[0.25, 90], [0.5, 120], [0.75, 60], [0.95, 120]] });
  const firstRays = res.findIndex((f) => f.rays > 0);
  const firstNight = res.findIndex((f) => f.day === 0.95);
  const worst = [...res.keys()].sort((a, b) => res[b].dt - res[a].dt).slice(0, 4).map((i) => ({ i, day: res[i].day, dt: +res[i].dt.toFixed(1) }));
  const steady = res.filter((f, i) => i > 5 && Math.abs(i - firstRays) > 3 && Math.abs(i - firstNight) > 3).map((f) => f.dt).sort((a, b) => a - b);
  const around = (k) => res.slice(Math.max(0, k - 2), k + 4).map((f) => +f.dt.toFixed(1));
  const o = { run: r + 1, firstRaysFrame: firstRays, aroundRays: around(firstRays), firstNightFrame: firstNight, aroundNight: around(firstNight), worst, p95Other: +steady[Math.floor(steady.length * 0.95)].toFixed(1) };
  console.log(JSON.stringify(o));
  all.push(o);
  await ctx.close();
}
await browser.close();
