// Carte de différence en rotation : deux images à 0,1 s d'écart (6 images à 60 i/s) pendant que la caméra tourne,
// et leur différence amplifiée (noir = rien n'a changé), comme les captures de retour utilisateur.
//
//   node tools/rotation-diff.mjs [--html f] [--out dossier] [--seed s] [--size 1920x1080] [--modes afk,souris]
//                                [--days jour,couchant,nuit] [--set CLE=valeur,…]
//
// - afk    : rotation AFK à pas fixe (10 °/s, comme en vrai à 60 i/s), images N et N+6 ;
// - souris : glisser réel à la souris (≈ 30 °/s, Playwright), images N et N+6 capturées dans la page.
// Écrit <mode>-<jour>-a.png, -b.png, -diff.png et diff.json (part de pixels qui changent, par bande d'écran).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : def; };
let HTML = path.resolve(root, opt('html', 'sakura-ascii.html'));
const OUT = path.resolve(root, opt('out', 'shots/session5/diff'));
const seed = opt('seed', 'sakura');
const [W, H] = opt('size', '1920x1080').split('x').map(Number);
const modes = opt('modes', 'afk,souris').split(',');
const DAYS = { jour: 0.25, couchant: 0.5, nuit: 0.78 };
const days = opt('days', 'jour,couchant,nuit').split(',');
fs.mkdirSync(OUT, { recursive: true });

// réglages remplacés dans le bloc de tête (copie temporaire)
const sets = opt('set', '');
if (sets) {
  let html = fs.readFileSync(HTML, 'utf8');
  for (const kv of sets.split(',')) {
    const [k, v] = kv.split('=');
    const re = new RegExp(`(\\n\\s*${k}:\\s*)[^,\\n]+,`);
    if (!re.test(html)) throw new Error(`${k} introuvable`);
    html = html.replace(re, `$1${v},`);
  }
  HTML = path.join(os.tmpdir(), `sakura-diff-${Date.now()}.html`);
  fs.writeFileSync(HTML, html);
}

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] }); } catch { /* suivant */ }
  }
  throw new Error('Ni Edge ni Chrome trouvés.');
}

// dans la page : attend `skip` images, capture l'image courante, attend 6 images, capture la suivante
const CAPTURE = async ([skip, gap]) => {
  for (let i = 0; i < skip; i++) await __sakura.nextFrame();
  await __sakura.nextFrame();
  const a = document.querySelector('canvas').toDataURL('image/png');
  for (let i = 0; i < gap - 1; i++) await __sakura.nextFrame();
  await __sakura.nextFrame();
  const b = document.querySelector('canvas').toDataURL('image/png');
  return { a, b };
};

// dans la page : différence amplifiée (max des canaux × 4, en niveaux de gris) + part de pixels changés par bande
const DIFF = async ([a, b]) => {
  const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
  const [ia, ib] = await Promise.all([load(a), load(b)]);
  const w = ia.width, h = ia.height;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, w, h);
  g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, w, h);
  const out = g.createImageData(w, h);
  const bands = 10, changed = new Array(bands).fill(0), lit = new Array(bands).fill(0);
  for (let y = 0; y < h; y++) {
    const band = Math.min(bands - 1, Math.floor((y / h) * bands));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d = Math.max(Math.abs(da.data[i] - db.data[i]), Math.abs(da.data[i + 1] - db.data[i + 1]), Math.abs(da.data[i + 2] - db.data[i + 2]));
      const v = Math.min(255, d * 4);
      out.data[i] = out.data[i + 1] = out.data[i + 2] = v; out.data[i + 3] = 255;
      if (d > 24) changed[band]++;
      if (Math.max(da.data[i], da.data[i + 1], da.data[i + 2]) > 60) lit[band]++;
    }
  }
  g.putImageData(out, 0, 0);
  const px = (w * h) / bands;
  return {
    png: cv.toDataURL('image/png'),
    // de haut en bas, % de pixels qui changent nettement (écart > 24 sur 255)
    changedPct: changed.map((n) => +((100 * n) / px).toFixed(1)),
    litPct: lit.map((n) => +((100 * n) / px).toFixed(1)),
  };
};

const save = (f, dataUrl) => fs.writeFileSync(f, Buffer.from(dataUrl.split(',')[1], 'base64'));

const browser = await launch();
const summary = {};
try {
  for (const mode of modes) {
    for (const dayName of days) {
      const ctx = await browser.newContext({ viewport: { width: W, height: H } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(pathToFileURL(HTML).href + `#seed=${seed}`);
      await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
      await page.evaluate((day) => {
        __sakura.afk = false;
        __sakura.finishGrowth();
        document.getElementById('help').classList.add('hidden');
        const st = document.createElement('style');
        st.textContent = '.hud, #regrow, #afk, #signature { visibility: hidden !important; transition: none !important; }';
        document.head.append(st);
        __sakura.view(20, 78);
        __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.cycles.day = day;
        __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
      }, DAYS[dayName]);
      await page.waitForTimeout(2500);
      let cap;
      if (mode === 'afk') {
        await page.evaluate(() => { __sakura.afk = true; __sakura.afkFixedDt = 1 / 60; __sakura.setManualAfk(true); });
        await page.waitForTimeout(4500); // montée en vitesse
        cap = await page.evaluate(CAPTURE, [10, 6]);
      } else {
        // glisser à la souris : ≈ 150 px/s vers la gauche (OrbitControls : 2π·dx/hauteur·0,6 → ≈ 30 °/s en 1080p)
        const x0 = W * 0.75, y0 = H * 0.45;
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        let done = false, x = x0;
        const mover = (async () => {
          while (!done && x > W * 0.05) { x -= 2.5; await page.mouse.move(x, y0); await page.waitForTimeout(16); }
        })();
        await page.waitForTimeout(700);
        cap = await page.evaluate(CAPTURE, [2, 6]);
        done = true; await mover; await page.mouse.up();
      }
      const d = await page.evaluate(DIFF, [cap.a, cap.b]);
      const base = path.join(OUT, `${mode}-${dayName}`);
      save(`${base}-a.png`, cap.a); save(`${base}-b.png`, cap.b); save(`${base}-diff.png`, d.png);
      summary[`${mode}-${dayName}`] = { changedPct: d.changedPct, litPct: d.litPct, errors };
      console.log(`${mode} ${dayName} : pixels changés par dixième d'écran (haut → bas) ${d.changedPct.join(' ')}`);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, 'diff.json'), JSON.stringify(summary, null, 1));
