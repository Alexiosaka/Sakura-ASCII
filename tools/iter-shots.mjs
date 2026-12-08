// Captures d'itération rapides (réglage visuel), mêmes conditions que compare.mjs.
//   node tools/iter-shots.mjs [--html f] [--out dossier] [--w 1600 --h 900] vue…
// Une vue = nom:azimut:polaire:zoom:jour[:clip]   ex. depart:20:78:1:0.25  couchant:20:78:1:0.5
// clip optionnel = x,y,l,h en px CSS. Sans vue : départ jour, couchant, nuit.
// Écrit aussi <nom>.txt : la grille de caractères (diagnostic des rangées, de la lisibilité).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const html = path.resolve(opt('html', 'sakura-ascii.html'));
const OUT = path.resolve(opt('out', 'shots/session4/iter'));
const W = Number(opt('w', 1600)), H = Number(opt('h', 900));
const seed = opt('seed', 'sakura');
const petals = Number(opt('petals', 0));
const views = argv.length ? argv : ['depart:20:78:1:0.25', 'couchant:20:78:1:0.5', 'nuit:20:78:1:0.78'];
fs.mkdirSync(OUT, { recursive: true });

let browser;
for (const channel of ['msedge', 'chrome']) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] }); break; } catch { /* suivant */ }
}
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(pathToFileURL(html).href + `#seed=${seed}`);
await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
await page.evaluate(() => {
  __sakura.afk = false; __sakura.finishGrowth();
  document.getElementById('help').classList.add('hidden');
  const st = document.createElement('style');
  st.textContent = '#signature, .hud, #regrow, #afk { visibility: hidden !important; transition: none !important; }';
  document.head.append(st);
  __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.25;
  __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
});
await page.waitForTimeout(2500);
for (const v of views) {
  const [name, az, polar, zoom, day, clip] = v.split(':');
  await page.evaluate(([a, p, z, d, n]) => {
    __sakura.cycles.day = Number(d);
    __sakura.view(Number(a), Number(p), Number(z));
    if (n) { __sakura.petals.clear(); __sakura.petals.emit(n, 0); }
  }, [az, polar, zoom || 1, day || 0.25, petals]);
  await page.waitForTimeout(petals ? 1500 : 900);
  const c = clip ? clip.split(',').map(Number) : null;
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...(c ? { clip: { x: c[0], y: c[1], width: c[2], height: c[3] } } : {}) });
  const txt = await page.evaluate(() => {
    const R = __sakura.readCells();
    const lines = [];
    for (let r = R.rows - 1; r >= 0; r--) {
      let s = '';
      for (let c = 0; c < R.cols; c++) { const g = R.glyph[r * R.cols + c]; s += g ? R.chars[g - 1] : ' '; }
      lines.push(s);
    }
    return lines.join('\n');
  });
  fs.writeFileSync(path.join(OUT, `${name}.txt`), txt);
}
console.log(JSON.stringify({ out: OUT, errors }));
await browser.close();
