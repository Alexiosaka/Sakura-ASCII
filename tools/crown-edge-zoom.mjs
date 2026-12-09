// Zooms du bord de la couronne sur le ciel (contour sombre, session 5) et vues des montagnes, mêmes conditions
// que compare.mjs (1600×900, graine « sakura », arbre adulte, floraison 0,4, cycles en pause).
//
//   node tools/crown-edge-zoom.mjs <fichier.html> <dossier de sortie> [--stab '{…}'] [--set 'js']
//
// Sorties : bord-jour.png (jour 0,25, bord haut de la couronne sur le ciel), bord-jour-soleil.png (jour 0,35,
// face au soleil), bord-couchant.png (0,5, contre-jour, bord le plus proche du soleil), bord-montagne.png
// (couronne devant une crête), et les vues entières correspondantes (vue-*.png). Zooms : 400×225 agrandis ×2.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const [htmlArg, outArg] = args;
const setJs = args.includes('--set') ? args[args.indexOf('--set') + 1] : '';
if (!htmlArg || !outArg) { console.error('usage : node tools/crown-edge-zoom.mjs <html> <dossier>'); process.exit(2); }
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });

let browser;
for (const channel of ['msedge', 'chrome']) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] }); break; } catch { /* suivant */ }
}
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(pathToFileURL(path.resolve(htmlArg)).href + '#seed=sakura');
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate((js) => {
  __sakura.afk = false;
  __sakura.finishGrowth();
  document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, #hud, .hud { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  Object.assign(__sakura.cycles, { paused: true, bloom: 0.4, day: 0.25 });
  __sakura.petalsEnabled = false;
  __sakura.petals.clear();
  __sakura.autoQuality = false;
  if (js) (0, eval)(js);
}, setJs);
await page.waitForTimeout(2500);

const setDay = (d) => page.evaluate((d) => { __sakura.cycles.day = d; }, d);
const view = async (az, polar) => { await page.evaluate(([a, p]) => __sakura.view(a, p), [az, polar]); await page.waitForTimeout(800); };
// point de la couronne (nœud à fleurs) qui minimise un critère à l'écran
const crownPoint = (crit) => page.evaluate((crit) => {
  const t = __sakura.tree.data, s = __sakura.sunScreen();
  let best = null, bd = Infinity;
  for (const n of t.nodes) {
    if (n.kind < 2) continue;
    const p = __sakura.screenOf(...n.p);
    if (p.x < 40 || p.x > 1560 || p.y < 40 || p.y > 860) continue;
    const d = crit === 'sun' ? Math.hypot(p.x - s.x, p.y - s.y) : crit === 'top' ? p.y : crit === 'left' ? p.x : -p.x;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}, crit);
async function zoom(name, p, dy = 0) {
  const w = 400, h = 225;
  const x = Math.max(0, Math.min(1600 - w, p.x - w / 2)), y = Math.max(0, Math.min(900 - h, p.y - h / 2 + dy));
  await page.screenshot({ path: path.join(OUT, name), clip: { x, y, width: w, height: h }, scale: 'css' });
}

await setDay(0.25); await view(20, 78);
await page.screenshot({ path: path.join(OUT, 'vue-jour.png') });
await zoom('bord-jour.png', await crownPoint('top'), 40);
await zoom('bord-montagne.png', await crownPoint('right'), 0);
await setDay(0.35);
const sunAz = await page.evaluate(() => __sakura.sunCameraAz());
await view(sunAz, 84);
await page.screenshot({ path: path.join(OUT, 'vue-jour-soleil.png') });
await zoom('bord-jour-soleil.png', await crownPoint('top'), 40);
await setDay(0.5); await view(20, 78);
await page.screenshot({ path: path.join(OUT, 'vue-couchant.png') });
await zoom('bord-couchant.png', await crownPoint('sun'));
await setDay(0.78); await page.waitForTimeout(600);
await page.screenshot({ path: path.join(OUT, 'vue-nuit.png') });
await zoom('bord-nuit.png', await crownPoint('top'), 40);
console.log(JSON.stringify({ errors }));
await browser.close();
