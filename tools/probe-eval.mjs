// Évalue une expression dans la page (vue de départ, conditions de koi-zoom.mjs), pour une variante.
//   node tools/probe-eval.mjs <html> [--set 'k=v,…'] [--day 0.25] --js "<expression asynchrone>"
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeVariant, parseSets } from './variant-html.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const html = makeVariant(path.resolve(args[0]), parseSets(opt('--set', '')), 'probe');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto(pathToFileURL(html).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate((d) => {
  __sakura.afk = false; __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden');
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = d; __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
}, +opt('--day', '0.25'));
await page.waitForTimeout(3000);
console.log(JSON.stringify(await page.evaluate(`(async () => (${opt('--js', '0')}))()`)));
await browser.close();
