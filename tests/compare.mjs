// Captures avant/après de la passe de finition, toujours dans les mêmes conditions :
// 1600×900, graine « sakura », arbre adulte, pleine floraison, cycles en pause.
//
//   node tests/compare.mjs <fichier.html> <dossier de sortie>
//
// Utilise uniquement l'API de test window.__sakura présente dans les deux versions.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [htmlArg, outArg] = process.argv.slice(2);
if (!htmlArg || !outArg) { console.error('usage : node tests/compare.mjs <html> <dossier>'); process.exit(2); }
const OUT = path.resolve(outArg);
fs.mkdirSync(OUT, { recursive: true });
const url = pathToFileURL(path.resolve(htmlArg)).href + '#seed=sakura';

let browser;
for (const channel of ['msedge', 'chrome']) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] }); break; } catch { /* suivant */ }
}
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; // sans effet sur une version qui n'a pas de mode AFK
  __sakura.finishGrowth();
  document.getElementById('help').classList.add('hidden');
  // signature (ajoutée après shots/finition2) : masquée sans la retirer, pour comparer à conditions égales
  const st = document.createElement('style');
  st.textContent = '#signature { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true;
  __sakura.cycles.bloom = 0.4;
  __sakura.cycles.day = 0.25;
  __sakura.petalsEnabled = false;
  __sakura.petals.clear();
  __sakura.autoQuality = false;
});
await page.waitForTimeout(800);

const shot = (name, clip) => page.screenshot({ path: path.join(OUT, name), ...(clip ? { clip } : {}) });
const setDay = (d) => page.evaluate((d) => { __sakura.cycles.day = d; }, d);
const view = async (az, polar, zoom = 1) => { await page.evaluate(([a, p, z]) => __sakura.view(a, p, z), [az, polar, zoom]); await page.waitForTimeout(700); };
// cadre centré sur un point 3D, borné à l'écran
const clipAround = (pt, w, h, dy = 0) => page.evaluate(([pt, w, h, dy]) => {
  const s = __sakura.screenOf(...pt);
  const x = Math.max(0, Math.min(1600 - w, s.x - w / 2)), y = Math.max(0, Math.min(900 - h, s.y - h / 2 + dy));
  return { x, y, width: w, height: h };
}, [pt, w, h, dy]);

// 4 (caméra) : vue de départ telle que l'utilisateur la découvre, de jour puis de nuit
await page.waitForTimeout(2200); // le cadrage automatique s'est posé
await shot('12-vue-depart-jour.png');
await setDay(0.78); await page.waitForTimeout(700);
await shot('12-vue-depart-nuit.png');
await setDay(0.25); await page.waitForTimeout(400);

// 3. tronc : crépuscule (vue entière) + gros plan de la base, au jour et au crépuscule
await view(20, 75);
await setDay(0.5); await page.waitForTimeout(500);
await shot('03-tronc-crepuscule.png');
const base = [0, 0.35, 0];
await shot('03-tronc-base-crepuscule.png', await clipAround(base, 640, 360, -40));
await setDay(0.25); await page.waitForTimeout(500);
await shot('03-tronc-base-jour.png', await clipAround(base, 640, 360, -40));

// 4. luminosité d'ensemble (jour, vue de départ)
await shot('04-luminosite-jour.png');

// 5. sol : vue plus plongeante, puis rasante
await view(20, 62);
await shot('05-sol-plongee.png');
await view(20, 84);
await shot('05-sol-rasant.png');

// 6. paysage : quatre directions, vue rasante, en journée et au crépuscule
for (const az of [20, 110, 200, 290]) {
  await view(az, 82);
  await shot(`06-paysage-${az}.png`);
}
await setDay(0.49); await page.waitForTimeout(400);
await view(110, 82);
await shot('06-paysage-110-crepuscule.png');
await setDay(0.25); await page.waitForTimeout(400);

// 7. couronne : gros plan en journée
await view(20, 75, 0.62);
await shot('07-couronne-zoom.png');
await view(20, 75);
await shot('07-couronne.png', { x: 200, y: 20, width: 1200, height: 560 });

// 8. jour/nuit
for (const [d, name] of [[0.03, 'aube'], [0.25, 'jour'], [0.5, 'crepuscule'], [0.78, 'nuit']]) {
  await setDay(d);
  await page.waitForTimeout(600);
  await shot(`08-${name}.png`);
}
await setDay(0.25);

// 12. soleil du jour depuis la vue de départ, à plusieurs heures ; puis vue tournée vers le soleil
// (azimut de la caméra dos au soleil inversé : __sakura.sunCameraAz(), absent des anciennes versions → 200°)
await view(20, 78);
for (const d of [0.15, 0.25, 0.35, 0.42]) {
  await setDay(d); await page.waitForTimeout(500);
  await shot(`12-jour-soleil-${String(d).slice(2)}.png`);
}
await setDay(0.35); await page.waitForTimeout(300);
const sunAz = await page.evaluate(() => (__sakura.sunCameraAz ? __sakura.sunCameraAz() : 200));
await view(sunAz, 84);
await shot('12-jour-face-au-soleil.png');

// 13. coucher de soleil à plusieurs moments (vue de départ), puis contre-jour : bord de la couronne, pétales en vol
await view(20, 78);
for (const [d, n] of [[0.46, 1], [0.5, 2], [0.52, 3], [0.545, 4]]) {
  await setDay(d); await page.waitForTimeout(600);
  await shot(`13-couchant-${n}.png`);
}
await setDay(0.5); await page.waitForTimeout(300);
await page.evaluate(() => { __sakura.petals.clear(); __sakura.petals.emit(500, 0); });
await page.waitForTimeout(1400);
const crownEdge = await page.evaluate(() => {
  // point de la couronne le plus proche du soleil à l'écran (ou le bord gauche de la couronne)
  const t = __sakura.tree.data, s = __sakura.sunScreen ? __sakura.sunScreen() : null;
  let best = null, bd = Infinity;
  for (const n of t.nodes) {
    if (n.kind < 2) continue;
    const p = __sakura.screenOf(...n.p);
    const d = s ? Math.hypot(p.x - s.x, p.y - s.y) : p.x;
    if (d < bd) { bd = d; best = n.p; }
  }
  return best;
});
await shot('13-contre-jour.png', await clipAround(crownEdge, 800, 450));
await page.evaluate(() => __sakura.petals.clear());

// 14. aube
await setDay(0.04); await page.waitForTimeout(600);
await shot('14-aube.png');
await setDay(0.25);

// 9. pétales au sol : une pluie, puis on attend qu'ils se posent
await page.evaluate(() => { __sakura.petals.clear(); __sakura.petals.emit(900, 0); });
await page.waitForTimeout(1600);
await view(20, 75);
await shot('01-petales-en-vol.png', { x: 400, y: 300, width: 800, height: 450 });
await page.waitForTimeout(9000);
await view(20, 62);
await shot('09-petales-sol.png');
await shot('09-petales-sol-zoom.png', await clipAround([0, 0, 0], 900, 400, 60));

// diagnostic du bogue 1 : cases à glyphe de pétale mais catégorie ≠ fleurs
const diag = await page.evaluate(() => __sakura.diagPetalCells ? __sakura.diagPetalCells() : null);

// 10. éclosion sur une branche nue
await page.evaluate(() => { __sakura.petals.clear(); __sakura.cycles.bloom = 0.93; });
await view(20, 75);
await page.waitForTimeout(1200);
const target = await page.evaluate(() => {
  const t = __sakura.tree.data;
  let best = null;
  t.nodes.forEach((n) => {
    if (n.r > 0.025 || n.kind < 2) return;
    const s = __sakura.screenOf(...n.p);
    if (!best || s.x < best.x) best = s;
  });
  return best;
});
const eclip = { x: Math.max(0, target.x - 260), y: Math.max(0, target.y - 180), width: 520, height: 360 };
await shot('10-eclosion-avant.png', eclip);
await page.mouse.click(target.x + 1, target.y + 1);
await page.waitForTimeout(350);
await shot('10-eclosion-eclat.png', eclip);
await page.waitForTimeout(1300);
await shot('10-eclosion-apres.png', eclip);

// graine spzwtq : branches basses à droite du tronc
await page.evaluate(() => __sakura.plant('spzwtq'));
await page.waitForFunction(() => __sakura.stats.seed === 'spzwtq' && __sakura.stats.state !== 'generating' && __sakura.stats.state !== 'withering', null, { timeout: 30000 });
await page.evaluate(() => { __sakura.finishGrowth(); __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.25; });
for (const az of [20, 110, 200]) {
  await view(az, 75);
  await page.waitForTimeout(400);
  await shot(`11-graine-spzwtq-${az}.png`);
}

console.log(JSON.stringify({ out: OUT, diag, lastClick: (await page.evaluate(() => __sakura.stats)).lastClick, errors }, null, 1));
await browser.close();
