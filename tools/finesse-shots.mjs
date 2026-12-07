// Prototype de la refonte ASCII : compare plusieurs finesses de grille dans les mêmes conditions
// que tests/compare.mjs (graine « sakura », arbre adulte, pleine floraison, cycles en pause).
//
//   node tools/finesse-shots.mjs [--sizes 11,9,7] [--out dossier] [--html fichier] [--perf] [--afk] [--ss 3]
//                                [--label nom] [--views depart,plongee]
//
// Pour chaque taille : copie temporaire du HTML avec FONT_SIZE (et SUPERSAMPLE) remplacés, puis
//   - captures 1600×900 : vue de départ (jour, nuit), vue plongeante, vignette 320 px ;
//   - captures 1920×1080 : vue de départ, zoom 1:1 de la couronne ;
//   - --perf : FPS au calme et sous pluie maximale en 1920×1080, plafonné (ce que l'on voit)
//              et non plafonné (vsync coupée, FPS visé 240 : temps réel d'une image) ;
//   - --afk  : stabilité pendant la rotation AFK (10 °/s, ~10 s, 1920×1080) : allers-retours A→B→A
//              en 3 images ou moins, par famille.
// Écrit un résumé JSON (resume-<label>.json) dans le dossier de sortie.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : def; };
const flag = (name) => argv.includes(`--${name}`);
const sizes = opt('sizes', '11,9,7').split(',').map(Number);
const OUT = path.resolve(root, opt('out', 'shots/session4/prototype'));
const HTML = path.resolve(root, opt('html', 'sakura-ascii.html'));
const SS = opt('ss', null);
const label = opt('label', 'proto');
const views = opt('views', 'depart,plongee').split(',');
fs.mkdirSync(OUT, { recursive: true });

/** Copie du HTML avec des réglages remplacés dans le bloc de tête (première occurrence de chaque clé). */
function variant(size, extra = {}) {
  let html = fs.readFileSync(HTML, 'utf8');
  const set = (key, val) => {
    const re = new RegExp(`(\\n\\s*${key}:\\s*)[^,\\n]+,`);
    if (!re.test(html)) throw new Error(`${key} introuvable dans ${HTML}`);
    html = html.replace(re, `$1${val},`);
  };
  if (size) set('FONT_SIZE', size);
  if (SS) set('SUPERSAMPLE', SS);
  for (const [k, v] of Object.entries(extra)) set(k, v);
  const f = path.join(os.tmpdir(), `sakura-finesse-${size || 'orig'}-${Object.values(extra).join('-') || 'base'}.html`);
  fs.writeFileSync(f, html);
  return f;
}

async function launch(extraArgs = []) {
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...extraArgs] }); } catch { /* suivant */ }
  }
  throw new Error('Ni Edge ni Chrome trouvés.');
}

async function open(browser, file, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(file).href + '#seed=sakura');
  await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
  await page.evaluate(() => {
    __sakura.afk = false;
    __sakura.finishGrowth();
    document.getElementById('help')?.classList.add('hidden');
    const st = document.createElement('style');
    st.textContent = '#signature { visibility: hidden !important; transition: none !important; }';
    document.head.append(st);
    __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.25;
    __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false;
  });
  await page.waitForTimeout(3000); // le cadrage automatique s'est posé
  return { ctx, page, errors };
}

/** Réduit une capture (PNG) à `w` px de large, dans le navigateur (lissage de qualité). */
async function thumbnail(page, png, w) {
  const b64 = await page.evaluate(async ([data, w]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const h = Math.round((img.height * w) / img.width);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png').split(',')[1];
  }, [png.toString('base64'), w]);
  return Buffer.from(b64, 'base64');
}

const frameStats = (page, n = 300) => page.evaluate(async (n) => {
  const t = []; let last = performance.now();
  const f0 = __sakura.stats.frames, t0 = performance.now();
  await new Promise((res) => { let k = 0; const f = (now) => { t.push(now - last); last = now; if (++k < n) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const dt = performance.now() - t0, df = __sakura.stats.frames - f0;
  t.shift(); t.sort((x, y) => x - y);
  const s = __sakura.stats;
  return {
    // intervalles entre deux rAF (plafonné : ce que l'on voit ; 16,7 ms = 60 FPS)
    median: +t[t.length >> 1].toFixed(2), p95: +t[Math.floor(t.length * 0.95)].toFixed(2),
    // images réellement rendues par l'appli pendant la mesure (non plafonné : capacité de la machine)
    fpsRendu: Number.isFinite(df) ? +((df / dt) * 1000).toFixed(1) : null,
    petals: s.petals, cols: s.cols, rows: s.rows, cpuMs: +s.cpuMs.toFixed(2),
  };
}, n);

async function rain(page) {
  const vp = page.viewportSize();
  await page.evaluate(() => { __sakura.petalsEnabled = true; });
  for (let i = 0; i < 16; i++) { await page.mouse.click(vp.width * (0.08 + 0.04 * (i % 4)), vp.height * 0.12); await page.waitForTimeout(150); }
}

/** Stabilité en rotation AFK : séquence des glyphes de chaque case, allers-retours A→B→A (≤ 3 images). */
const afkMeasure = (page, seconds) => page.evaluate(async (seconds) => {
  __sakura.afk = true;
  __sakura.setManualAfk(true);
  await new Promise((r) => setTimeout(r, 4500)); // montée en vitesse (~3 s)
  const fam = ['fleurs', 'bois', 'herbe', 'ciel', 'roche', 'tapis', 'plaine', 'brume'];
  // encre de chaque glyphe, mesurée avec une même police de référence pour toutes les versions :
  // un aller-retour entre deux glyphes de même encre (: ↔ ;) se voit bien moins qu'entre vide et @
  const chars = __sakura.readCells().chars;
  const cv = document.createElement('canvas'); cv.width = 24; cv.height = 40;
  const g2 = cv.getContext('2d', { willReadFrequently: true });
  g2.font = 'bold 32px Consolas, monospace'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
  const inkOf = chars.map((ch) => {
    g2.fillStyle = '#000'; g2.fillRect(0, 0, 24, 40); g2.fillStyle = '#fff'; g2.fillText(ch, 12, 21);
    const d = g2.getImageData(0, 0, 24, 40).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i];
    return s / (255 * 24 * 40);
  });
  const maxInk = Math.max(...inkOf);
  const ink = (gi) => (gi ? inkOf[gi - 1] / maxInk : 0);
  let h0 = null, h1 = null, h2 = null, wrev = 0;
  const wrevCat = new Array(8).fill(0);
  let frames = 0, changes = 0, rev = 0, inked = 0;
  const revCat = new Array(8).fill(0), cellsCat = new Array(8).fill(0);
  const az0 = __sakura.cameraState.az;
  const t0 = performance.now();
  while (performance.now() - t0 < seconds * 1000) {
    await new Promise((r) => requestAnimationFrame(r));
    const R = __sakura.readCells();
    const g = R.glyph;
    if (h0) {
      for (let k = 0; k < g.length; k++) {
        if (g[k] !== h0[k]) {
          changes++;
          // retour à un glyphe vu 2 ou 3 images plus tôt, après en avoir changé : aller-retour
          if ((h1 && g[k] === h1[k] && h0[k] !== g[k]) || (h2 && g[k] === h2[k] && h1 && h1[k] !== g[k])) {
            rev++; revCat[R.cat[k]]++;
            const w = Math.abs(ink(g[k]) - ink(h0[k])); wrev += w; wrevCat[R.cat[k]] += w;
          }
        }
      }
    }
    for (let k = 0; k < g.length; k++) if (g[k]) { inked++; cellsCat[R.cat[k]]++; }
    h2 = h1; h1 = h0; h0 = g.slice();
    frames++;
  }
  const secs = (performance.now() - t0) / 1000;
  __sakura.setManualAfk(false);
  const byFam = {}, byFamW = {};
  fam.forEach((f, i) => {
    if (cellsCat[i] / frames <= 50) return;
    byFam[f] = +((revCat[i] / secs) / (cellsCat[i] / frames) * 1000).toFixed(2);
    byFamW[f] = +((wrevCat[i] / secs) / (cellsCat[i] / frames) * 1000).toFixed(2);
  });
  return {
    secondes: +secs.toFixed(1), images: frames, fpsPendantMesure: +(frames / secs).toFixed(1),
    degres: +(((__sakura.cameraState.az - az0 + 540) % 360) - 180).toFixed(1),
    casesEncrees: Math.round(inked / frames),
    changementsParImage: +(changes / frames).toFixed(0),
    allersRetoursParSeconde: +(rev / secs).toFixed(1),
    // allers-retours par seconde pour 1000 cases encrées : comparable d'une finesse à l'autre
    allersRetoursPour1000: +((rev / secs) / (inked / frames) * 1000).toFixed(2),
    parFamillePour1000: byFam,
    // même mesure pondérée par l'écart d'encre entre les deux glyphes (0–1) : le fourmillement visible
    pondereePour1000: +((wrev / secs) / (inked / frames) * 1000).toFixed(2),
    pondereeParFamillePour1000: byFamW,
  };
}, seconds);

const summary = { label, sizes: {}, date: new Date().toISOString() };
const browser = await launch();
for (const size of sizes) {
  const key = String(size || 'orig');
  const res = (summary.sizes[key] = {});
  const file = variant(size);
  // 1600×900 : vues et vignette
  {
    const { ctx, page, errors } = await open(browser, file, 1600, 900);
    const s = await page.evaluate(() => __sakura.stats);
    res.grille1600 = `${s.cols}×${s.rows}`;
    if (views.includes('depart')) {
      const png = await page.screenshot({ path: path.join(OUT, `${key}-vue-depart-jour.png`) });
      fs.writeFileSync(path.join(OUT, `${key}-vignette-320.png`), await thumbnail(page, png, 320));
      await page.evaluate(() => { __sakura.cycles.day = 0.78; });
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(OUT, `${key}-vue-depart-nuit.png`) });
      await page.evaluate(() => { __sakura.cycles.day = 0.25; });
      await page.waitForTimeout(500);
    }
    if (views.includes('plongee')) {
      await page.evaluate(() => __sakura.view(20, 62));
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(OUT, `${key}-sol-plongee.png`) });
    }
    if (views.includes('rasant')) {
      await page.evaluate(() => __sakura.view(20, 84));
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(OUT, `${key}-sol-rasant.png`) });
    }
    if (views.includes('paysage')) {
      await page.evaluate(() => __sakura.view(110, 82));
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(OUT, `${key}-paysage-110.png`) });
    }
    res.erreurs = errors;
    await ctx.close();
  }
  // 1920×1080 : vue de départ, zoom 1:1 sur la couronne, perf et stabilité AFK
  if (views.includes('depart') || flag('perf') || flag('afk')) {
    const { ctx, page, errors } = await open(browser, file, 1920, 1080);
    const s = await page.evaluate(() => __sakura.stats);
    res.grille1080 = `${s.cols}×${s.rows}`;
    if (views.includes('depart')) {
      await page.screenshot({ path: path.join(OUT, `${key}-1080-vue-depart.png`) });
      const c = await page.evaluate(() => {
        const t = __sakura.tree.data;
        const p = __sakura.screenOf((t.bbMin[0] + t.bbMax[0]) / 2, t.bbMax[1] * 0.78, (t.bbMin[2] + t.bbMax[2]) / 2);
        return { x: Math.round(Math.min(1920 - 480, Math.max(0, p.x - 240))), y: Math.round(Math.min(1080 - 270, Math.max(0, p.y - 135))), width: 480, height: 270 };
      });
      await page.screenshot({ path: path.join(OUT, `${key}-1080-zoom-couronne.png`), clip: c });
    }
    if (flag('perf')) {
      res.perfPlafonne = { calme: await frameStats(page) };
      await rain(page);
      res.perfPlafonne.pluie = await frameStats(page);
      await page.screenshot({ path: path.join(OUT, `${key}-1080-pluie.png`) });
      await page.evaluate(() => { __sakura.petalsEnabled = false; __sakura.petals.clear(); });
    }
    if (flag('afk')) {
      await page.waitForTimeout(500);
      res.afk = await afkMeasure(page, 10);
    }
    res.erreurs1080 = errors;
    await ctx.close();
  }
  console.log(key, JSON.stringify(res));
}
await browser.close();

// temps réel d'une image : vsync coupée et FPS visé 240 (l'appli ne saute plus d'image)
if (flag('perf')) {
  const fast = await launch(['--disable-gpu-vsync', '--disable-frame-rate-limit']);
  for (const size of sizes) {
    const key = String(size || 'orig');
    const file = variant(size, { FPS: 240 });
    const { ctx, page } = await open(fast, file, 1920, 1080);
    const calme = await frameStats(page, 400);
    await rain(page);
    const pluie = await frameStats(page, 400);
    summary.sizes[key].perfNonPlafonne = { calme, pluie };
    console.log(key, 'non plafonné', JSON.stringify({ calme, pluie }));
    await ctx.close();
  }
  await fast.close();
}
fs.writeFileSync(path.join(OUT, `resume-${label}.json`), JSON.stringify(summary, null, 1));
console.log(`résumé : ${path.join(OUT, `resume-${label}.json`)}`);
