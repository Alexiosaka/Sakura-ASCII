// Vérification automatique du livrable avec Playwright (bibliothèque) : accepte file://.
// Utilise l'Edge ou le Chrome installés (playwright-core, aucun navigateur téléchargé).
//
//   node tests/verify.mjs smoke            chargement en file:// : console, réseau, pousse, captures
//   node tests/verify.mjs seeds [n]        vignettes de n graines tirées au hasard (défaut 12)
//   node tests/verify.mjs slide [jour,couchant,nuit] [--stab json] [--seconds n] [--runs n] [--long n]   rotation AFK :
//        glissement par bande de profondeur (à 6 images, et à --long images = 120 par défaut, tronc compris),
//        fourmillement (trois chiffres : trajectoire 3×3, trajectoire stricte, case d'écran), traînée ;
//        --runs n passages par moment (pire et moyenne) (alias : stability-afk)
//   node tests/verify.mjs palette          le rose reste le plus lumineux (jour, nuit)
//   node tests/verify.mjs pulse [jour,…] [--runs n]   pulsation des ronds des fleurs (variation du diamètre affiché)
//   node tests/verify.mjs contours [jour,…]  bande de 2 cases autour de la couronne et des pétales : jamais plus sombre que le fond
//   node tests/verify.mjs portrait         cadrage en 1280×720 et 1920×1080 (site pour PC uniquement)
//   options : --http (sert via http://127.0.0.1:4173 au lieu de file://), --headed
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const mode = args[0] || 'smoke';
const useHttp = args.includes('--http');
const headed = args.includes('--headed');
const OUT = path.join(root, 'shots', 'verify');
fs.mkdirSync(OUT, { recursive: true });
const htmlArg = args.includes('--html') ? path.resolve(args[args.indexOf('--html') + 1]) : path.join(root, 'sakura-ascii.html');
const pageUrl = (seed) => (useHttp ? `http://127.0.0.1:4173/` : pathToFileURL(htmlArg).href) + (seed ? `#seed=${encodeURIComponent(seed)}` : '');

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: !headed, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
    } catch { /* essai suivant */ }
  }
  throw new Error('Ni Edge ni Chrome trouvés.');
}

/** Ouvre la page et collecte console + réseau. */
async function open(browser, { seed, width = 1600, height = 900, reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion });
  const page = await ctx.newPage();
  const log = { console: [], requests: [], pageErrors: [] };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log.console.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('request', (r) => log.requests.push(r.url()));
  await page.goto(pageUrl(seed));
  await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
  // pas de rotation AFK pendant les mesures (elle démarrerait après 30 s sans souris)
  await page.evaluate(() => { __sakura.afk = false; });
  // diagnostic : réglage de stabilisation forcé pour toute la session (--stab '{"…":…}')
  if (args.includes('--stab')) await page.evaluate((v) => __sakura.debug.stab(v), JSON.parse(args[args.indexOf('--stab') + 1]));
  return { ctx, page, log };
}

/**
 * Masque (ou réaffiche) les éléments d'interface pendant une mesure au pixel près : leurs fondus
 * (signature, aide, messages) feraient varier les captures. Ils restent dans la page :
 * visibility: hidden, sans transition, et rien d'autre ne change.
 */
async function hideUi(page, on = true) {
  await page.evaluate((on) => {
    let st = document.getElementById('test-hide-ui');
    if (on && !st) {
      st = document.createElement('style');
      st.id = 'test-hide-ui';
      st.textContent = '.hud, #regrow, #afk, #signature { visibility: hidden !important; transition: none !important; animation: none !important; }';
      document.head.append(st);
    } else if (!on && st) st.remove();
  }, on);
}

async function grow(page) {
  await page.evaluate(() => { __sakura.finishGrowth(); document.getElementById('help').classList.add('hidden'); });
  await page.waitForTimeout(600);
}

function report(name, ok, detail = '') {
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) process.exitCode = 1;
}

const browser = await launch();
try {
  if (mode === 'smoke') {
    const { page, log, ctx } = await open(browser, { seed: 'sakura' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, 'pousse.png') });
    await grow(page);
    await page.screenshot({ path: path.join(OUT, 'adulte.png') });
    const info = await page.evaluate(() => ({ stats: __sakura.stats, gpu: __sakura.gpu, url: location.href }));
    const foreign = log.requests.filter((u) => !u.startsWith(useHttp ? 'http://127.0.0.1:4173/' : 'file:') && !u.startsWith('data:'));
    report(`chargement en ${useHttp ? 'http' : 'file://'}`, info.stats.state !== 'generating', info.url);
    report('console sans erreur ni avertissement', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    report('aucune requête réseau externe', foreign.length === 0, foreign.join(', ') || `${log.requests.length} requête(s), toutes locales`);
    report('graine écrite dans l’URL', info.url.includes('#seed=sakura'));
    // icônes de l'onglet : intégrées (data URI) et décodables, aux tailles annoncées
    const icons = await page.evaluate(() => Promise.all([...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(async (l) => {
      const img = new Image(); img.src = l.href;
      try { await img.decode(); return `${l.rel} ${l.getAttribute('sizes')} → ${img.naturalWidth}×${img.naturalHeight}${l.href.startsWith('data:image/png') ? '' : ' (pas en data URI)'}`; } catch { return `${l.rel} illisible`; }
    })));
    report('icônes de l’onglet intégrées et lisibles', icons.length === 3 && icons.every((s) => /→ (\d+)×\1$/.test(s) && s.includes(s.match(/(\d+)x/)[1] + '×')), icons.join(', '));
    console.log(`     GPU : ${info.gpu}`);
    console.log(`     stats : ${JSON.stringify(info.stats)}`);
    await ctx.close();
  } else if (mode === 'seeds') {
    const n = Number(args[1]) || 12;
    const seeds = Array.from({ length: n }, () => Math.floor(Math.random() * 2 ** 32).toString(36).slice(-6));
    const ctxs = await open(browser, { seed: seeds[0], width: 1280, height: 720 });
    const { page } = ctxs;
    for (const s of seeds) {
      await page.evaluate((s) => __sakura.plant(s), s);
      await page.waitForFunction((s) => __sakura.stats.seed === s && __sakura.stats.state !== 'generating' && __sakura.stats.state !== 'withering', s, { timeout: 30000 });
      await grow(page);
      await page.evaluate(() => __sakura.view(20, 75));
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, `seed-${s}.png`) });
    }
    fs.writeFileSync(path.join(OUT, 'seeds.json'), JSON.stringify(seeds));
    report(`${n} graines capturées`, true, seeds.join(' '));
    report('console sans erreur', ctxs.log.console.length === 0, ctxs.log.console.join(' | '));
    await ctxs.ctx.close();
  } else if (mode === 'step4') {
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => __sakura.view(20, 75));
    // 1. cycle de floraison
    for (const [p, name] of [[0.05, '1-bourgeons'], [0.18, '2-eclosion'], [0.4, '3-pleine'], [0.72, '4-chute'], [0.93, '5-repos']]) {
      await page.evaluate((p) => { __sakura.cycles.bloom = p; __sakura.cycles.paused = true; }, p);
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `floraison-${name}.png`) });
    }
    await page.evaluate(() => { __sakura.cycles.bloom = 0.4; });
    await page.waitForTimeout(1000);
    // 2. calme de la brise : part des cases qui changent par seconde, souris immobile
    const cellsChanged = async (ms) => page.evaluate(async (ms) => {
      const a = __sakura.readCells();
      await new Promise((r) => setTimeout(r, ms));
      const b = __sakura.readCells();
      let ch = 0, ink = 0;
      for (let i = 0; i < a.glyph.length; i++) { if (a.glyph[i] || b.glyph[i]) ink++; if (a.glyph[i] !== b.glyph[i]) ch++; }
      return { changed: ch, ink, pct: +(100 * ch / ink).toFixed(1) };
    }, ms);
    const calm = await cellsChanged(1000);
    report('brise seule : cases modifiées en 1 s', true, `${calm.changed} / ${calm.ink} cases encrées (${calm.pct} %)`);
    // 3. vent souris, brise coupée pour isoler son effet
    const vp = page.viewportSize();
    await page.mouse.move(vp.width * 0.25, vp.height * 0.3);
    // brise et pétales coupés : on isole l'effet de la souris
    await page.evaluate(() => { __sakura.U.uBreeze.value = 0; __sakura.petalsEnabled = false; __sakura.petals.clear(); });
    await page.waitForTimeout(600);
    const still = await cellsChanged(400);
    // rafale : on balaie la couronne, puis on suit image par image l'écart à l'état de repos.
    // Attendu : un frisson net, qui s'éteint vite et ne revient pas (aucun rebond).
    const rest = await page.evaluate(() => Array.from(__sakura.readCells().glyph));
    let peak = 0;
    const sweep = [];
    for (let i = 0; i <= 14; i++) sweep.push([vp.width * (0.3 + i * 0.03), vp.height * (0.3 + 0.008 * i)]);
    const series = await page.evaluate(async ({ rest, sweep }) => {
      const out = [];
      let prev = rest;
      // n : écart au repos ; a : cases qui ont changé depuis l'image précédente (activité)
      const diff = () => { const g = __sakura.readCells().glyph; let n = 0, a = 0; for (let k = 0; k < g.length; k++) { if (g[k] !== rest[k]) n++; if (g[k] !== prev[k]) a++; } prev = g; return [n, a]; };
      const cv = document.getElementById('view');
      for (const [x, y] of sweep) {
        cv.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
        await new Promise((r) => requestAnimationFrame(r));
        const [n, a] = diff();
        out.push({ n, a, v: __sakura.U.uMouseVel.value.length() });
      }
      const t0 = performance.now();
      while (performance.now() - t0 < 1600) {
        await new Promise((r) => requestAnimationFrame(r));
        const [n, a] = diff();
        out.push({ n, a, after: performance.now() - t0 });
      }
      return out;
    }, { rest, sweep });
    peak = Math.max(...series.map((s) => s.v || 0));
    const top = Math.max(...series.map((s) => s.n));
    const topA = Math.max(...series.map((s) => s.a));
    const after = series.filter((s) => s.after !== undefined);
    // activité lissée sur 3 images
    const act = after.map((s, i) => (s.a + (after[i - 1]?.a ?? s.a) + (after[i + 1]?.a ?? s.a)) / 3);
    const firstLow = act.findIndex((a) => a <= topA * 0.15);
    const rebound = firstLow >= 0 ? Math.max(0, ...act.slice(firstLow)) : topA;
    const at1s = after.filter((s) => s.after > 1000).map((s) => s.a);
    const settled = after[after.length - 1].n;
    report('rafale souris : les rameaux frémissent', top > 40, `pointe ${peak.toFixed(2)} m/s, jusqu'à ${top} cases s'écartent du repos (brise coupée : ${still.changed} en 400 ms)`);
    report('rafale souris : retour au repos sans rebond', firstLow >= 0 && rebound <= topA * 0.35 && Math.max(...at1s) <= 2,
      `activité max ${topA} cases/image, sous 15 % après ${firstLow >= 0 ? after[firstLow].after.toFixed(0) : '∞'} ms, remontée ensuite ${rebound.toFixed(1)}, ` +
      `${Math.max(...at1s)} case(s)/image après 1 s ; écart au repos ${top} → ${settled} cases (hystérésis : une case peut se reposer sur le palier voisin)`);
    await page.screenshot({ path: path.join(OUT, 'vent-souris.png') });
    // une rafale détache quelques pétales des grappes traversées
    await page.evaluate(() => { __sakura.petalsEnabled = true; __sakura.petals.clear(); });
    for (let i = 0; i <= 14; i++) { await page.mouse.move(vp.width * (0.3 + i * 0.03), vp.height * 0.3); await page.waitForTimeout(16); }
    const detached = await page.evaluate(() => __sakura.petals.count);
    report('rafale souris : quelques pétales se détachent', detached > 0 && detached < 120, `${detached} pétales`);
    await page.evaluate(() => { __sakura.petalsEnabled = false; __sakura.petals.clear(); });
    await page.evaluate((b) => { __sakura.U.uBreeze.value = b; }, 0.35);
    await page.mouse.move(vp.width * 0.5, vp.height * 0.95);
    await page.waitForTimeout(1500);
    const vel2 = await page.evaluate(() => __sakura.U.uMouseVel.value.length());
    report('le vent souris retombe', vel2 < 0.2, `${vel2.toFixed(3)} m/s après 1,5 s`);
    // 4. clavier
    const k = await page.evaluate(() => ({ paused: __sakura.cycles.paused }));
    await page.evaluate(() => { __sakura.cycles.paused = false; });
    await page.keyboard.press(' ');
    await page.keyboard.press('+'); await page.keyboard.press('+');
    await page.keyboard.press('b');
    const s = await page.evaluate(() => ({ paused: __sakura.cycles.paused, speed: __sakura.cycles.speed, phase: __sakura.cycles.bloomPhaseName, notice: document.getElementById('notice').textContent }));
    report('clavier espace / + / B', s.paused === true && s.speed === 4 && s.phase === 'chute des pétales', JSON.stringify(s));
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'step5') {
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 75); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; });
    await page.waitForTimeout(800);
    const vp = page.viewportSize();
    // 1. clic dans le ciel : secousse + pluie
    await page.mouse.click(vp.width * 0.08, vp.height * 0.12);
    const s1 = await page.evaluate(() => __sakura.stats);
    report('clic hors branche : secousse + pluie', s1.lastClick === 'shake' && s1.petals > 150, `${s1.petals} pétales`);
    for (const ms of [500, 1300, 2500]) {
      await page.waitForTimeout(ms === 500 ? 500 : ms - (ms === 1300 ? 500 : 1300));
      await page.screenshot({ path: path.join(OUT, `pluie-${ms}ms.png`) });
    }
    // 2. suite de captures rapprochées pour voir la culbute d'un même pétale
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(90); await page.screenshot({ path: path.join(OUT, `culbute-${i}.png`) }); }
    // 3. accumulation au sol
    await page.waitForTimeout(6000);
    const s3 = await page.evaluate(() => __sakura.stats);
    await page.screenshot({ path: path.join(OUT, 'sol.png') });
    report('accumulation au sol', s3.petalsGround > 50, `${s3.petalsGround} au sol, ${s3.petalsAir} en l'air`);
    // 4. pluie au maximum : clics répétés jusqu'à remplir le réservoir
    let frames = [];
    for (let i = 0; i < 14; i++) {
      await page.mouse.click(vp.width * (0.1 + 0.05 * (i % 3)), vp.height * 0.15);
      await page.waitForTimeout(250);
    }
    const perf = await page.evaluate(async () => {
      const t = [];
      let last = performance.now();
      await new Promise((res) => { let n = 0; const f = (now) => { t.push(now - last); last = now; if (++n < 120) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      t.sort((a, b) => a - b);
      return { median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], stats: __sakura.stats };
    });
    await page.screenshot({ path: path.join(OUT, 'pluie-max.png') });
    report('pluie au maximum', perf.stats.petals >= 2000, `${perf.stats.petals} pétales, simulation ${perf.stats.petalMs} ms/image, rAF médiane ${perf.median.toFixed(1)} ms, p95 ${perf.p95.toFixed(1)} ms, FPS app ${perf.stats.fps.toFixed(0)}`);
    // 5. éclosion sur une branche nue (phase repos)
    await page.evaluate(() => { __sakura.petals.clear(); __sakura.cycles.bloom = 0.93; });
    await page.waitForTimeout(1200);
    const target = await page.evaluate(() => {
      const t = __sakura.tree.data;
      // un rameau fin, bien visible : le plus à gauche à l'écran parmi les nœuds fins
      let best = null;
      t.nodes.forEach((n, i) => {
        if (n.r > 0.025 || n.kind < 2) return;
        const s = __sakura.screenOf(...n.p);
        if (!best || s.x < best.x) best = { ...s, i };
      });
      return best;
    });
    await page.screenshot({ path: path.join(OUT, 'eclosion-avant.png') });
    await page.mouse.click(target.x + 1, target.y + 1);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, 'eclosion-apres.png') });
    const s5 = await page.evaluate(() => __sakura.stats);
    report('clic près d’une branche nue : éclosion', s5.lastClick === 'bloom', `cible (${target.x.toFixed(0)}, ${target.y.toFixed(0)})`);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'step6') {
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => { __sakura.cycles.paused = true; __sakura.cycles.bloom = 0.4; });
    for (const [d, name] of [[0.03, '1-aube'], [0.25, '2-jour'], [0.5, '3-crepuscule'], [0.78, '4-nuit']]) {
      for (const az of [20, 200]) {
        await page.evaluate(([d, az]) => { __sakura.cycles.day = d; __sakura.view(az, 75); }, [d, az]);
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT, `jour-${name}-${az}.png`) });
      }
    }
    await page.evaluate(() => { __sakura.cycles.day = 0.2; });
    await page.keyboard.press('n');
    const ph = await page.evaluate(() => __sakura.cycles.dayPhaseName);
    report('touche N : phase suivante', ph === 'crépuscule', ph);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'stability') {
    const { page, ctx, log } = await open(browser, { seed: 'sakura', width: 1600, height: 900 });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 75); __sakura.cycles.bloom = 0.4; __sakura.cycles.day = 0.25; });
    await page.waitForTimeout(2500); // la caméra s'immobilise
    // 1. tout figé : deux captures successives identiques au pixel près (interface masquée)
    await hideUi(page);
    await page.evaluate(() => __sakura.freeze(true));
    await page.waitForTimeout(400);
    const a = await page.screenshot();
    await page.waitForTimeout(700);
    const b = await page.screenshot();
    report('tout figé : diff de pixels nul', a.equals(b), `${a.length} octets comparés`);
    await page.evaluate(() => __sakura.freeze(false));
    await hideUi(page, false);
    // 2. animation en marche (brise, herbe, cycles ×1), sans pétales ni souris :
    //    aucune case des zones immobiles (tronc sous 0,9 m, ciel vide) ne change sur 150 images
    // la lecture GPU de la grille à chaque image ralentit le rendu : on fige la qualité automatique pendant la mesure
    await page.evaluate(() => { __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false; });
    await page.waitForTimeout(1000);
    const ssBefore = await page.evaluate(() => __sakura.supersample);
    const measureStill = (pauseCycles, day = 0.25) => page.evaluate(async ([pauseCycles, day]) => {
      __sakura.cycles.day = day;
      __sakura.cycles.paused = pauseCycles;
      await new Promise((res) => setTimeout(res, 500));
      const R = __sakura.readCells();
      const { cols, rows } = R;
      const at = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c);
      // axe du tronc entre 0 et 0,9 m (longueur depuis la racine < 0,9 : flexion nulle)
      const tn = __sakura.tree.data.nodes.filter((n) => n.kind === 0 && !n.root && n.path < 0.9);
      const axis = new Map(); // ligne → colonne de l'axe
      for (const n of tn) { const c = __sakura.cellOf(...n.p); axis.set(c.row, c.col); }
      const rowsT = [...axis.keys()].sort((a, b) => a - b);
      const trunk = [], edge = [], sky = [];
      const isWood = (c, r) => { const k = at(c, r); return k >= 0 && R.glyph[k] && R.cat[k] === 1; };
      // tronc : sur chaque ligne, la rangée de bois continue autour de l'axe ;
      // cœur = rangée privée d'une case à chaque bord ; bords = les deux cases extrêmes.
      // On saute les 2 lignes au contact du sol (l'herbe y touche le bois).
      for (const r of rowsT.slice(2)) {
        const ac = axis.get(r);
        if (!isWood(ac, r)) continue;
        let l = ac, h = ac;
        while (isWood(l - 1, r)) l--;
        while (isWood(h + 1, r)) h++;
        for (let c = l; c <= h; c++) (c === l || c === h ? edge : trunk).push(at(c, r));
      }
      // ligne d'horizon à l'écran : au-dessous, le sol (l'herbe y ondule exprès) ; au-dessus, le ciel
      const az = (__sakura.cameraState.az * Math.PI) / 180, t = __sakura.tree.data;
      const tx = (t.bbMin[0] + t.bbMax[0]) / 2, tz = (t.bbMin[2] + t.bbMax[2]) / 2;
      const horizonRow = __sakura.cellOf(tx - 1000 * Math.sin(az), 0, tz - 1000 * Math.cos(az)).row;
      for (let r = horizonRow + 2; r < rows; r++) for (let c = 0; c < cols; c++) {
        // ciel vide : case vide entourée de cases vides sur 2 de rayon
        let empty = true;
        for (let dr = -2; dr <= 2 && empty; dr++) for (let dc = -2; dc <= 2; dc++) { const k = at(c + dc, r + dr); if (k >= 0 && R.glyph[k]) { empty = false; break; } }
        if (empty) sky.push(at(c, r));
      }
      // on compte les cases qui ont changé au moins une fois (pas chaque image)
      const changedT = new Set(), changedE = new Set(), changedS = new Set(), detail = [];
      let anyChanges = 0, prev = R;
      const toggles = new Uint16Array(R.glyph.length);
      // clignotement : retour rapide A→B→A (B tenu 1 ou 2 images) ; 3 retours ou plus en 2,5 s = la case clignote
      const blinks = new Uint16Array(R.glyph.length);
      const g1 = R.glyph.slice(), g2 = R.glyph.slice(), g3 = R.glyph.slice();
      const hist = new Map();
      for (let f = 0; f < 150; f++) {
        await new Promise((res) => requestAnimationFrame(res));
        const C = __sakura.readCells();
        for (const k of trunk) if (C.glyph[k] !== R.glyph[k]) { if (!changedT.has(k)) detail.push(`${R.chars[R.glyph[k] - 1] ?? ' '}${R.cat[k]}→${C.chars[C.glyph[k] - 1] ?? ' '}${C.cat[k]} @${k % cols},${Math.floor(k / cols)}`); changedT.add(k); }
        for (const k of edge) if (C.glyph[k] !== R.glyph[k]) changedE.add(k);
        // ciel vide : les étoiles (famille 3) et les nuages (8) qui scintillent ou dérivent exprès ne comptent pas
        for (const k of sky) if (C.glyph[k] !== R.glyph[k] && C.cat[k] !== 3 && C.cat[k] !== 8 && !(R.glyph[k] && (R.cat[k] === 3 || R.cat[k] === 8))) changedS.add(k);
        for (let k = 0; k < C.glyph.length; k++) {
          if (C.glyph[k] !== prev.glyph[k]) {
            anyChanges++; toggles[k]++;
            // suite des glyphes des cases qui changent souvent (diagnostic du clignotement)
            if ((C.glyph[k] === g2[k] && g2[k] !== g1[k]) || (C.glyph[k] === g3[k] && g1[k] === g2[k] && g2[k] !== g3[k])) blinks[k]++;
            if ((toggles[k] >= 4 || blinks[k] >= 1) && !hist.has(k)) hist.set(k, []);
          }
          if (hist.has(k)) hist.get(k).push(`${C.chars[C.glyph[k] - 1] ?? '·'}${C.cat[k]}`);
        }
        g3.set(g2); g2.set(g1); g1.set(C.glyph);
        prev = C;
      }
      const flickerCells = [...hist.keys()].filter((k) => blinks[k] >= 3).slice(0, 6)
        .map((k) => `@${k % cols},${Math.floor(k / cols)} (${blinks[k]} retours) ${hist.get(k).slice(-40).join(' ')}`);
      return { trunk: trunk.length, edge: edge.length, sky: sky.length, trunkChanges: changedT.size, edgeChanges: changedE.size, skyChanges: changedS.size, perFrame: +(anyChanges / 150).toFixed(1), cells: cols * rows, detail: detail.join(' '),
        flicker: blinks.reduce((n, v) => n + (v >= 3 ? 1 : 0), 0), flickerCells: flickerCells.join(' | '),
        // pour info : cases qui changent 8 fois ou plus en 2,5 s (le balancement de la couronne au vent en fait partie)
        busy: toggles.reduce((n, v) => n + (v >= 8 ? 1 : 0), 0), blinkTotal: blinks.reduce((n, v) => n + v, 0) };
    }, [pauseCycles, day]);
    const res = await measureStill(true);
    const dusk = await measureStill(true, 0.5);
    const night = await measureStill(true, 0.78);
    const withCycles = await measureStill(false);
    report('brise + herbe en marche (cycles en pause) : cœur du tronc immobile', res.trunk > 10 && res.trunkChanges === 0, `${res.trunk} cases surveillées, ${res.trunkChanges} ont changé ${res.detail}`);
    console.log(`     bords du tronc (bois + herbe qui ondule derrière) : ${res.edgeChanges} / ${res.edge} cases ont changé au moins une fois en 150 images`);
    report('brise + herbe en marche (cycles en pause) : ciel vide immobile', res.sky > 500 && res.skyChanges === 0, `${res.sky} cases surveillées, ${res.skyChanges} ont changé`);
    console.log(`     avec le cycle jour/nuit en marche (×1) : ${withCycles.trunkChanges} / ${withCycles.trunk} cases du cœur du tronc ont changé une fois (la lumière tourne), ciel ${withCycles.skyChanges} / ${withCycles.sky}`);
    for (const [r, name] of [[res, 'jour'], [dusk, 'couchant'], [night, 'nuit']]) {
      report(`aucune case ne clignote (3 retours A→B→A rapides en 2,5 s), ${name}`, r.flicker === 0, `${r.flicker} case(s) ${r.flickerCells}`);
      console.log(`     ${name} : ${r.blinkTotal} retours rapides en tout ; ${r.busy} case(s) changent ≥ 8 fois (mouvement lent au vent, pour info)`);
    }
    report('couchant : ciel vide immobile', dusk.skyChanges === 0, `${dusk.skyChanges} / ${dusk.sky}`);
    console.log(`     nuit : ${night.skyChanges} / ${night.sky} cases de ciel vide ont changé (étoiles qui scintillent exprès)`);
    console.log(`     sur-échantillonnage ${ssBefore} → ${await page.evaluate(() => __sakura.supersample)}`);
    console.log(`     pour info : ${res.perFrame} cases changent par image en moyenne sur ${res.cells} (brise + herbe + cycles)`);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'perf') {
    // 1080p, 60 i/s visées : p95 de l'intervalle entre deux images ≤ 17,5 ms (aucune image sautée),
    // au calme puis sous la pluie de pétales au maximum, en plein jour puis au couchant (rayons, nuages)
    const { page, ctx, log } = await open(browser, { seed: 'sakura', width: 1920, height: 1080 });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 75); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.cycles.day = 0.25; __sakura.autoQuality = false; });
    const measure = () => page.evaluate(async () => {
      const t = []; let last = performance.now();
      await new Promise((res) => { let n = 0; const f = (now) => { t.push(now - last); last = now; if (++n < 300) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      t.shift(); t.sort((x, y) => x - y);
      const s = __sakura.stats;
      return { median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)], worst: t[t.length - 1], petals: s.petals, petalMs: s.petalMs, cpuMs: s.cpuMs, cols: s.cols, rows: s.rows, ss: __sakura.supersample };
    });
    const LIMIT = 17.5;
    const fmt = (m) => `rAF médiane ${m.median.toFixed(1)} ms, p95 ${m.p95.toFixed(1)} ms, pire ${m.worst.toFixed(1)} ms, CPU image ${m.cpuMs.toFixed(1)} ms, grille ${m.cols}×${m.rows}, SS ${m.ss}`;
    const vp = page.viewportSize();
    const rainMax = async () => { for (let i = 0; i < 16; i++) { await page.mouse.click(vp.width * (0.08 + 0.04 * (i % 4)), vp.height * 0.12); await page.waitForTimeout(150); } };
    for (const [day, name] of [[0.25, 'jour'], [0.5, 'couchant']]) {
      await page.evaluate((d) => { __sakura.cycles.day = d; __sakura.petals.clear(); }, day);
      await page.waitForTimeout(600);
      const calm = await measure();
      report(`1920×1080 au calme, ${name}`, calm.p95 <= LIMIT, fmt(calm));
      await rainMax();
      const rain = await measure();
      report(`1920×1080 pluie au maximum, ${name}`, rain.p95 <= LIMIT && rain.petals >= 2000, `${rain.petals} pétales, simulation ${rain.petalMs} ms, ${fmt(rain)}`);
      await page.screenshot({ path: path.join(OUT, `perf-1080-pluie-${name}.png`) });
    }
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    console.log(`     GPU : ${await page.evaluate(() => __sakura.gpu)}`);
    await ctx.close();
  } else if (mode === 'stability-afk' || mode === 'slide') {
    // Rotation AFK à pas fixe (10 °/s, 1/60 s par image) : la texture doit glisser avec la scène, sans fourmiller.
    //  - glissement par bande de profondeur : chaque case de l'image t-6, reprojetée par sa profondeur et les deux
    //    matrices de caméra, doit mieux correspondre à l'image t décalée qu'à l'image t non décalée (vitre de douche) ;
    //  - allers-retours A→B→A en ≤ 3 images, case d'écran par case d'écran (mesure de la session 4), pondérés par
    //    l'écart d'encre, pour 1000 cases encrées et par seconde SIMULÉE (60 images, indépendant de la vitesse de
    //    mesure). Seule, elle récompense une case qui ne change jamais, et compte comme défaut le simple passage
    //    d'un trait fin qui glisse : pour information ;
    //  - allers-retours sur trajectoire (critère, indépendant du shader) : le point de la scène vu dans une case est
    //    suivi en arrière par sa profondeur et les matrices de caméra (case la plus proche aux images t-1, t-2,
    //    t-3). A→B→A compte seulement si le B de l'image du milieu n'existe nulle part dans le voisinage 3×3 de la
    //    case à l'image t : un point qui avance d'une fraction de case tombe tantôt dans une case, tantôt dans sa
    //    voisine, et l'arrondi ramasserait sinon un motif voisin (faux aller-retour). Le vrai clignotement d'une case
    //    dans un aplat, lui, est compté ;
    //  - allers-retours le long du contenu suivi par le rendu (case source de sa mémoire) : pour information
    //    seulement, le rendu choisissant sa source par concordance, ce chiffre se flatte lui-même.
    //  - traînée : aucune case de fleurs là où la couronne n'est plus.
    //  - allers-retours sur trajectoire STRICTS (information, troisième chiffre) : même suivi, mais A→B→A compte dès
    //    que B est absent de la case suivie elle-même (sans exclure un B présent chez une voisine, ni un point isolé).
    //    Le critère 3×3 peut masquer un vrai clignotement dans un semis (B = vide ou « . » presque toujours voisin) :
    //    l'écart entre les deux chiffres borne ce qui est masqué.
    //  - glissement à long intervalle (--long images, 120 = 2 s : le tronc, près du pivot de l'orbite, n'avance que
    //    de 2-3 cases en 1 s) : même score ; critère pour le tronc seulement (les bandes du sol ont des fondus liés à
    //    la distance à la caméra, qui restent à l'écran par construction) ; déplacement attendu médian rapporté.
    //  - variante stricte centrée (information) : seulement les points dont la position suivie tombe à moins de 0,3
    //    case du centre d'une case aux trois images (aucune ambiguïté d'arrondi), ramenée au même nombre de cases.
    // Option --stab '{"denoise":1,…}' : stabilisation forcée (diagnostic).
    const { page, ctx, log } = await open(browser, { seed: 'sakura', width: 1600, height: 900 });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 78); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false; });
    await page.waitForTimeout(2500);
    const LIMITS = { total: 6.0, tapis: 8, roche: 5, herbe: 8 };
    const SLIDE_MIN = 0.3;
    const only = args[1] && !args[1].startsWith('--') ? args[1].split(',') : null;
    const stab = args.includes('--stab') ? JSON.parse(args[args.indexOf('--stab') + 1]) : null;
    const seconds = args.includes('--seconds') ? +args[args.indexOf('--seconds') + 1] : 10;
    const calm = args.includes('--calm'); // diagnostic : sans brise
    const runs = args.includes('--runs') ? Math.max(1, +args[args.indexOf('--runs') + 1]) : 1;
    const LONG = args.includes('--long') ? Math.max(7, +args[args.indexOf('--long') + 1]) : 120;
    const results = {};
    for (const [day, name] of [[0.25, 'jour'], [0.5, 'couchant'], [0.78, 'nuit']]) {
      if (only && !only.includes(name)) continue;
      for (let run = 1; run <= runs; run++) {
      const r = await page.evaluate(async ([seconds, day, stab, calm, LONG]) => {
        __sakura.debug.stab(stab);
        const breeze0 = __sakura.U.uBreeze.value;
        if (calm) __sakura.U.uBreeze.value = 0;
        __sakura.cycles.day = day;
        __sakura.afk = true;
        __sakura.afkFixedDt = 1 / 60;
        __sakura.setManualAfk(true);
        await new Promise((res) => setTimeout(res, 4500)); // montée en vitesse (~3 s)
        const fam = ['fleurs', 'bois', 'herbe', 'ciel', 'roche', 'tapis', 'plaine', 'brume', 'nuages', 'f9', 'f10', 'f11'];
        const chars = __sakura.readCells().chars;
        // encre de chaque glyphe, mesurée avec une même police de référence
        const cv = document.createElement('canvas'); cv.width = 24; cv.height = 40;
        const g2 = cv.getContext('2d', { willReadFrequently: true });
        g2.font = 'bold 32px Consolas, monospace'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
        const inkOf = chars.map((ch) => {
          g2.fillStyle = '#000'; g2.fillRect(0, 0, 24, 40); g2.fillStyle = '#fff'; g2.fillText(ch, 12, 21);
          const d = g2.getImageData(0, 0, 24, 40).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i];
          return s / (255 * 24 * 40);
        });
        // formes dessinées (session 6) : absentes de la police de référence ; leur encre réelle (atlas) est ramenée
        // à l'échelle de cette police par un caractère commun (#), les autres glyphes gardent leur mesure d'avant
        const atl = __sakura.atlasInk ? __sakura.atlasInk() : { chars: [], ink: [], shape: [] }; // versions d'avant : aucune forme
        const refI = atl.chars.indexOf('#'), refF = chars.indexOf('#');
        if (refI >= 0 && refF >= 0) chars.forEach((ch, i) => { if (atl.shape.includes(ch)) inkOf[i] = atl.ink[i] * inkOf[refF] / Math.max(atl.ink[refI], 1e-6); });
        const maxInk = Math.max(...inkOf);
        const ink = (gi) => (gi ? inkOf[gi - 1] / maxInk : 0);

        // ---- reprojection (indépendante du shader) : case + profondeur linéaire → monde → case d'une autre image
        let cols = 0, rows = 0;
        const toWorld = (k, d, M) => {
          const c = k % cols, r = (k - c) / cols;
          const x = ((c + 0.5) / cols) * 2 - 1, y = ((r + 0.5) / rows) * 2 - 1;
          const P = M.P, W = M.W;
          const v = d > 0 ? [(x * d) / P[0], (y * d) / P[5], -d, 1] : [x / P[0], y / P[5], -1, 0];
          return [0, 1, 2, 3].map((i) => W[i] * v[0] + W[4 + i] * v[1] + W[8 + i] * v[2] + W[12 + i] * v[3]);
        };
        const toCell = (p, M) => {
          const V = M.V, P = M.P;
          const e = [0, 1, 2, 3].map((i) => V[i] * p[0] + V[4 + i] * p[1] + V[8 + i] * p[2] + V[12 + i] * p[3]);
          const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15] * e[3];
          if (cw <= 1e-6) return -1;
          const cx = (P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12] * e[3]) / cw;
          const cy = (P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13] * e[3]) / cw;
          const c = Math.floor((cx * 0.5 + 0.5) * cols), r = Math.floor((cy * 0.5 + 0.5) * rows);
          return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
        };
        const BANDS = ['proche', 'sol', 'plaine', 'lointain', 'couronne', 'tronc'];
        const bandOf = (f, k) => {
          const cat = f.cat[k], d = f.depth[k];
          if (cat === 3 || cat === 8 || d <= 0 || d > 150) return -1;
          if (f.own[k] >= 0.1 && cat === 0) return 4;
          if (f.own[k] >= 0.1 && cat === 1) return 5;
          return d < 12 ? 0 : d < 22 ? 1 : d < 40 ? 2 : 3;
        };
        const isolated = (h, k) => {
          const c0 = k % cols, r0 = (k - c0) / cols;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const c = c0 + dc, r = r0 + dr;
            if (c >= 0 && r >= 0 && c < cols && r < rows && h[r * cols + c]) return false;
          }
          return true;
        };
        const hist = [], histL = [];
        let frames = 0, inked = 0, wrevS = 0, wrevC = 0, wrevT = 0, wrevT3 = 0, wrevT4 = 0, nT = 0, nT4 = 0, pointPass = 0, linkedN = 0;
        const wrevCatT4 = new Array(12).fill(0), nCatT = new Array(12).fill(0), nCatT4 = new Array(12).fill(0);
        // la position continue (en cases) tombe-t-elle franchement dans une case (à moins de 0,3 du centre) ?
        const centered = (p, M) => {
          const V = M.V, P = M.P;
          const e = [0, 1, 2, 3].map((i) => V[i] * p[0] + V[4 + i] * p[1] + V[8 + i] * p[2] + V[12 + i] * p[3]);
          const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15] * e[3];
          if (cw <= 1e-6) return false;
          const cx = ((P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12] * e[3]) / cw * 0.5 + 0.5) * cols;
          const cy = ((P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13] * e[3]) / cw * 0.5 + 0.5) * rows;
          return Math.abs(cx - Math.floor(cx) - 0.5) < 0.3 && Math.abs(cy - Math.floor(cy) - 0.5) < 0.3;
        };
        const wrevCatT = new Array(12).fill(0), wrevBandT = new Array(6).fill(0), wrevCatT3 = new Array(12).fill(0);
        const nearestCell = (p, M) => {
          const V = M.V, P = M.P;
          const e = [0, 1, 2, 3].map((i) => V[i] * p[0] + V[4 + i] * p[1] + V[8 + i] * p[2] + V[12 + i] * p[3]);
          const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15] * e[3];
          if (cw <= 1e-6) return -1;
          const cx = (P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12] * e[3]) / cw;
          const cy = (P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13] * e[3]) / cw;
          const c = Math.floor((cx * 0.5 + 0.5) * cols), r = Math.floor((cy * 0.5 + 0.5) * rows);
          return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
        };
        const inNeighborhood = (h, k, glyph) => {
          const c0 = k % cols, r0 = (k - c0) / cols;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            const c = c0 + dc, r = r0 + dr;
            if (c >= 0 && r >= 0 && c < cols && r < rows && h[r * cols + c] === glyph) return true;
          }
          return false;
        };
        const wrevBandC = new Array(6).fill(0), cellsBand = new Array(6).fill(0);
        const wrevCatS = new Array(12).fill(0), wrevCatC = new Array(12).fill(0), cellsCat = new Array(12).fill(0);
        const sl = BANDS.map(() => ({ n: 0, inf: 0, sh: 0, un: 0, changed: 0 }));
        const slL = BANDS.map(() => ({ n: 0, inf: 0, sh: 0, un: 0, changed: 0 }));
        const slMoves = BANDS.map(() => []);
        let trailMax = 0, trailSum = 0;
        const trailOther = new Array(12).fill(0);
        let bandBad = 0, bandCells = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < seconds * 1000) {
          await __sakura.nextFrame();
          const R = __sakura.readCells();
          const cover = __sakura.readCoverCells();
          const f = { g: R.glyph, cat: R.cat, ori: R.oriented, depth: __sakura.readDepthCells(), own: cover.own, flower: cover.flower, src: cover.source || new Int32Array(R.glyph.length).fill(-1), M: __sakura.camMatrices() };
          cols = R.cols; rows = R.rows;
          const g = f.g, n = g.length;
          // traînée : case de fleurs affichée sans fleur dessous
          let trail = 0;
          for (let k = 0; k < n; k++) {
            if (!g[k] || f.ori[k]) continue;
            if (f.cat[k] === 0 && f.flower[k] < 0.02) trail++;
            else if (f.own[k] < 0.02) trailOther[f.cat[k]]++;
          }
          trailMax = Math.max(trailMax, trail); trailSum += trail;
          const [h0, h1, h2] = [hist[0], hist[1], hist[2]];
          if (h0) {
            for (let k = 0; k < n; k++) {
              // (1) case d'écran par case d'écran (session 4)
              if (g[k] !== h0.g[k] && ((h1 && g[k] === h1.g[k]) || (h2 && g[k] === h2.g[k] && h1 && h1.g[k] !== g[k]))) {
                const w = Math.abs(ink(g[k]) - ink(h0.g[k]));
                if (!g[k] && h0.g[k] && isolated(h0.g, k)) pointPass += w;
                else { wrevS += w; wrevCatS[f.cat[k]] += w; }
              }
              // (2) sur la trajectoire (profondeur + matrices, indépendant du rendu)
              if (h1) {
                const pw = toWorld(k, f.depth[k], f.M);
                const k0 = nearestCell(pw, h0.M), k1 = nearestCell(pw, h1.M), k2 = h2 ? nearestCell(pw, h2.M) : -1;
                if (k0 >= 0 && k1 >= 0) {
                  const a0 = h0.g[k0], a1 = h1.g[k1], a2 = k2 >= 0 ? h2.g[k2] : -1;
                  const back = g[k] !== a0 && (g[k] === a1 || (a2 >= 0 && g[k] === a2 && a1 !== g[k]));
                  // (2 bis) strict : B absent de la case suivie elle-même suffit (aucune exclusion)
                  if (back) { const w = Math.abs(ink(g[k]) - ink(a0)); wrevT3 += w; wrevCatT3[f.cat[k]] += w; }
                  // (2 ter) strict centré : même chose, seulement pour les points sans ambiguïté d'arrondi
                  if (g[k] || a0) {
                    nT++; nCatT[f.cat[k]]++;
                    if (centered(pw, h0.M) && centered(pw, h1.M) && (!h2 || k2 < 0 || centered(pw, h2.M))) {
                      nT4++; nCatT4[f.cat[k]]++;
                      if (back) { const w = Math.abs(ink(g[k]) - ink(a0)); wrevT4 += w; wrevCatT4[f.cat[k]] += w; }
                    }
                  }
                  if (back && !inNeighborhood(g, k, a0)) {
                    const w = Math.abs(ink(g[k]) - ink(a0));
                    if (!(!g[k] && a0 && isolated(h0.g, k0))) {
                      wrevT += w; wrevCatT[f.cat[k]] += w;
                      const b = bandOf(f, k); if (b >= 0) wrevBandT[b] += w;
                    }
                  }
                }
              }
              // (3) le long du contenu suivi par le rendu (source de sa mémoire), sinon même case d'écran
              if (h1) {
                const k0 = f.src[k] >= 0 ? f.src[k] : k;
                const k1 = h0.src[k0] >= 0 ? h0.src[k0] : k0;
                const k2 = h2 ? (h1.src[k1] >= 0 ? h1.src[k1] : k1) : -1;
                if (f.src[k] >= 0) linkedN++;
                const a0 = h0.g[k0], a1 = h1.g[k1], a2 = k2 >= 0 ? h2.g[k2] : -1;
                if (g[k] !== a0 && (g[k] === a1 || (a2 >= 0 && g[k] === a2 && a1 !== g[k]))) {
                  const w = Math.abs(ink(g[k]) - ink(a0));
                  if (!(!g[k] && a0 && isolated(h0.g, k0))) { wrevC += w; wrevCatC[f.cat[k]] += w; }
                }
              }
            }
            // bande lointaine (session 4) : 38 % du haut, meilleur décalage entier
            const r0 = Math.floor(rows * 0.62);
            let best = Infinity, bestN = 0;
            for (let dx = -3; dx <= 3; dx++) {
              let bad = 0, m = 0;
              for (let r = r0; r < rows; r++) for (let c = 4; c < cols - 4; c++) {
                const a = g[r * cols + c], b = h0.g[r * cols + c + dx];
                if (a || b) { m++; if (Math.abs(ink(a) - ink(b)) > 0.15) bad++; }
              }
              if (bad < best) { best = bad; bestN = m; }
            }
            bandBad += best; bandCells += bestN;
          }
          // (3) glissement : image t-6 reprojetée sur l'image t, une image sur trois
          const h6 = hist[5];
          if (h6 && frames % 3 === 0) {
            for (let k = 0; k < n; k++) {
              const b = bandOf(h6, k);
              if (b < 0) continue;
              const k2 = toCell(toWorld(k, h6.depth[k], h6.M), f.M);
              if (k2 < 0) continue;
              // mouvement attendu trop petit (pivot de l'orbite : tronc) : décalé et non décalé se confondent
              if (Math.abs((k2 % cols) - (k % cols)) + Math.abs(Math.floor(k2 / cols) - Math.floor(k / cols)) < 2) continue;
              const s = sl[b], g0 = h6.g[k], a = g[k2], u = g[k];
              s.n++;
              if (u !== g0) s.changed++;
              if (a !== u) { s.inf++; if (a === g0) s.sh++; if (u === g0) s.un++; }
            }
          }
          // (3 bis) glissement à long intervalle (LONG images) : bandes lentes (tronc près du pivot)
          const hL = histL.length >= LONG ? histL[LONG - 1] : null;
          if (hL && frames % 3 === 0) {
            for (let k = 0; k < n; k++) {
              const b = bandOf(hL, k);
              if (b < 0) continue;
              const k2 = toCell(toWorld(k, hL.depth[k], hL.M), f.M);
              if (k2 < 0) continue;
              const mv = Math.abs((k2 % cols) - (k % cols)) + Math.abs(Math.floor(k2 / cols) - Math.floor(k / cols));
              if (slMoves[b].length < 20000 && (k % 7) === 0) slMoves[b].push(mv);
              if (mv < 2) continue;
              const s = slL[b], g0 = hL.g[k], a = g[k2], u = g[k];
              s.n++;
              if (u !== g0) s.changed++;
              if (a !== u) { s.inf++; if (a === g0) s.sh++; if (u === g0) s.un++; }
            }
          }
          for (let k = 0; k < n; k++) if (g[k]) { inked++; cellsCat[f.cat[k]]++; const b = bandOf(f, k); if (b >= 0) cellsBand[b]++; }
          hist.unshift(f); if (hist.length > 6) hist.pop();
          histL.unshift({ g: f.g, cat: f.cat, depth: f.depth, own: f.own, M: f.M }); if (histL.length > LONG) histL.pop();
          frames++;
        }
        const realSecs = (performance.now() - t0) / 1000, simSecs = frames / 60;
        __sakura.setManualAfk(false);
        __sakura.afkFixedDt = 0;
        __sakura.afk = false;
        __sakura.debug.stab(null);
        __sakura.U.uBreeze.value = breeze0;
        const perK = (w, secs, cells) => +((w / secs) / (cells / frames) * 1000).toFixed(2);
        const byFamS = {}, byFamC = {}, byFamT = {}, famCells = {};
        fam.forEach((nm, i) => {
          if (cellsCat[i] / frames <= 5) return;
          byFamT[nm] = perK(wrevCatT[i], simSecs, cellsCat[i]);
          byFamC[nm] = perK(wrevCatC[i], simSecs, cellsCat[i]);
          byFamS[nm] = perK(wrevCatS[i], simSecs, cellsCat[i]);
          famCells[nm] = Math.round(cellsCat[i] / frames);
        });
        const byFamT3 = {}, byFamT4 = {};
        fam.forEach((nm, i) => {
          if (cellsCat[i] / frames <= 5) return;
          byFamT3[nm] = perK(wrevCatT3[i], simSecs, cellsCat[i]);
          byFamT4[nm] = nCatT4[i] ? perK(wrevCatT4[i] * (nCatT[i] / nCatT4[i]), simSecs, cellsCat[i]) : null;
        });
        const byBandC = {};
        BANDS.forEach((nm, i) => { if (cellsBand[i] / frames > 5) byBandC[nm] = perK(wrevBandT[i], simSecs, cellsBand[i]); });
        const slide = {};
        BANDS.forEach((nm, i) => {
          const s = sl[i];
          slide[nm] = { S: s.inf ? +((s.sh - s.un) / s.inf).toFixed(3) : null, shifted: s.inf ? +(s.sh / s.inf).toFixed(3) : null,
            unshifted: s.inf ? +(s.un / s.inf).toFixed(3) : null, informative: s.inf, infPct: s.n ? +((100 * s.inf) / s.n).toFixed(1) : 0,
            renewal: s.inf ? +(s.changed / s.inf).toFixed(3) : null };
        });
        const med = (a) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
        const slideLong = {};
        BANDS.forEach((nm, i) => {
          const s = slL[i];
          slideLong[nm] = { S: s.inf ? +((s.sh - s.un) / s.inf).toFixed(3) : null, shifted: s.inf ? +(s.sh / s.inf).toFixed(3) : null,
            unshifted: s.inf ? +(s.un / s.inf).toFixed(3) : null, informative: s.inf, infPct: s.n ? +((100 * s.inf) / s.n).toFixed(1) : 0,
            moveMedian: med(slMoves[i]) };
        });
        const trailOth = {};
        fam.forEach((nm, i) => { if (trailOther[i]) trailOth[nm] = +(trailOther[i] / frames).toFixed(2); });
        return {
          fps: +(frames / realSecs).toFixed(1), frames,
          totalT: perK(wrevT, simSecs, inked), byFamT,
          totalT3: perK(wrevT3, simSecs, inked), byFamT3, slideLong, long: LONG,
          totalT4: nT4 ? perK(wrevT4 * (nT / nT4), simSecs, inked) : null, byFamT4, centeredPct: nT ? +((100 * nT4) / nT).toFixed(1) : 0,
          totalC: perK(wrevC, simSecs, inked), byFamC, byBandC, linkedPct: +((100 * linkedN) / Math.max(1, (frames - 2) * cols * rows)).toFixed(1),
          totalS: perK(wrevS, simSecs, inked), byFamS,
          totalS_old: perK(wrevS, realSecs, inked),
          famCells, slide,
          trail: { maxPerFrame: trailMax, meanPerFrame: +(trailSum / frames).toFixed(2), otherPerFrame: trailOth },
          bandeLointaine: +(100 * bandBad / Math.max(1, bandCells)).toFixed(2),
          pointsQuiGlissent: perK(pointPass, simSecs, inked),
        };
      }, [seconds, day, stab, calm, LONG]);
      (results[name] ||= []).push(r);
      console.log(`  ${name}${runs > 1 ? ` (passage ${run}/${runs})` : ''} : ${r.frames} images, ${r.fps} i/s pendant la mesure`);
      // glissement : critère « vitre de douche »
      for (const [b, s] of Object.entries(r.slide)) {
        const detail = `S ${s.S} (décalée ${s.shifted} / non décalée ${s.unshifted}), ${s.informative} cases informatives (${s.infPct} %), renouvellement ${s.renewal}`;
        if (s.informative >= 1000) report(`glissement ${name} ${b} : S ≥ ${SLIDE_MIN}`, s.S >= SLIDE_MIN, detail);
        else console.log(`     ${b} : ${detail} (trop peu de cases informatives pour un seuil)`);
      }
      for (const [b, s] of Object.entries(r.slideLong)) {
        const detail = `S ${s.S} (décalée ${s.shifted} / non décalée ${s.unshifted}), ${s.informative} cases informatives (${s.infPct} %), déplacement attendu médian ${s.moveMedian} cases`;
        if (b === 'tronc' && s.informative >= 1000) report(`glissement ${name} ${b} à ${r.long} images : S ≥ ${SLIDE_MIN}`, s.S >= SLIDE_MIN, detail);
        else console.log(`     ${b} à ${r.long} images (information) : ${detail}`);
      }
      report(`allers-retours ${name} sur trajectoire ≤ ${LIMITS.total}`, r.totalT <= LIMITS.total, `${r.totalT} ${JSON.stringify(r.byFamT)}`);
      console.log(`     fourmillement : trajectoire 3×3 (critère) ${r.totalT} | trajectoire stricte ${r.totalT3} ${JSON.stringify(r.byFamT3)} | stricte centrée ${r.totalT4} ${JSON.stringify(r.byFamT4)} (${r.centeredPct} % des points) | case d'écran ${r.totalS}`);
      // seuil par famille seulement si elle occupe au moins 50 cases en moyenne
      for (const f of ['tapis', 'roche', 'herbe']) {
        if (r.byFamT[f] === undefined) continue;
        if (r.famCells[f] >= 50) report(`allers-retours ${name} : ${f} ≤ ${LIMITS[f]}`, r.byFamT[f] <= LIMITS[f], `${r.byFamT[f]} (${r.famCells[f]} cases)`);
        else console.log(`     ${f} : ${r.byFamT[f]} sur ${r.famCells[f]} cases en moyenne (trop peu pour un seuil, compté dans le total)`);
      }
      console.log(`     sur trajectoire, par bande de profondeur : ${JSON.stringify(r.byBandC)}`);
      console.log(`     pour information, le long du contenu suivi par le rendu : ${r.totalC} ${JSON.stringify(r.byFamC)} ; ${r.linkedPct} % des cases suivies`);
      console.log(`     pour information, case d'écran par case d'écran : ${r.totalS} par seconde simulée ${JSON.stringify(r.byFamS)} (${r.totalS_old} par seconde réelle, comme en session 4)`);
      report(`traînée ${name} : aucune case de fleurs hors de la couronne`, r.trail.maxPerFrame === 0, `max ${r.trail.maxPerFrame} par image ; autres familles sans couverture (par image) ${JSON.stringify(r.trail.otherPerFrame)}`);
      console.log(`     bande lointaine : ${r.bandeLointaine} % des cases encrées diffèrent de l'image précédente décalée ; points isolés qui glissent (exclus) : ${r.pointsQuiGlissent}`);
      await page.waitForTimeout(1500);
      }
      // plusieurs passages : pire et moyenne des chiffres principaux
      if (runs > 1) {
        const L = results[name];
        const agg = (get, worst) => {
          const v = L.map(get).filter((x) => x !== null && x !== undefined);
          return v.length ? { pire: worst(...v), moyenne: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), valeurs: v } : null;
        };
        const hi = (get) => agg(get, Math.max), lo = (get) => agg(get, Math.min);
        const sum = {
          'trajectoire 3×3': hi((r) => r.totalT), 'trajectoire stricte': hi((r) => r.totalT3), 'stricte centrée': hi((r) => r.totalT4), "case d'écran": hi((r) => r.totalS),
          'traînée max': hi((r) => r.trail.maxPerFrame),
        };
        for (const f of ['fleurs', 'bois', 'herbe', 'roche', 'tapis', 'plaine']) {
          sum[`${f} 3×3`] = hi((r) => r.byFamT[f]); sum[`${f} stricte`] = hi((r) => r.byFamT3[f]); sum[`${f} stricte centrée`] = hi((r) => r.byFamT4[f]);
          sum[`${f} écran`] = hi((r) => r.byFamS[f]);
        }
        for (const b of ['proche', 'sol', 'plaine', 'lointain', 'couronne', 'tronc']) {
          sum[`glissement ${b}`] = lo((r) => (r.slide[b].informative >= 1000 ? r.slide[b].S : null));
          sum[`glissement ${b} à ${LONG} images`] = lo((r) => (r.slideLong[b].informative >= 1000 ? r.slideLong[b].S : null));
        }
        console.log(`  ${name} : ${runs} passages, pire / moyenne`);
        for (const [k, v] of Object.entries(sum)) if (v) console.log(`     ${k} : pire ${v.pire}, moyenne ${v.moyenne} (${v.valeurs.join(' ; ')})`);
        results[name + '-synthese'] = sum;
      }
    }
    const tag = stab ? '-' + Object.entries(stab).map(([k, v]) => `${k}${v}`).join('-') : '';
    fs.writeFileSync(path.join(OUT, `slide${tag}.json`), JSON.stringify({ stab, results }, null, 1));
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'cycle') {
    // Session 7 : le matin à l'image, caméra fixe (vue de départ), scène figée (vent), cycle avancé pas à pas de la
    // nuit au jour en passant par 1 → 0. Mesure la luminosité et la couleur moyennes du ciel (haut de l'image) et
    // de l'image entière : aucun saut d'un pas à l'autre, et le matin ne revient pas vers la nuit.
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 75); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.autoQuality = false; __sakura.petalsEnabled = false; __sakura.petals.clear(); });
    await page.waitForTimeout(2500);
    await hideUi(page);
    await page.evaluate(() => __sakura.freeze(true));
    const STEP = 0.002;
    const days = [];
    for (let d = 0.86; d < 1 - 1e-9; d += STEP) days.push(+d.toFixed(4));
    for (let d = 0; d <= 0.2 + 1e-9; d += STEP) days.push(+d.toFixed(4));
    const rows = [];
    for (const day of days) {
      const phase = await page.evaluate(async (d) => {
        __sakura.cycles.day = d;
        for (let i = 0; i < 3; i++) await __sakura.nextFrame();
        return __sakura.cycles.dayPhaseName;
      }, day);
      const shot = (await page.screenshot()).toString('base64');
      const v = await page.evaluate(async (b64) => {
        const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
        const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
        g.drawImage(bmp, 0, 0);
        const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
        const band = (y0, y1) => { let r = 0, gg = 0, b = 0, n = 0; for (let y = Math.floor(y0 * bmp.height); y < y1 * bmp.height; y++) for (let x = 0; x < bmp.width; x++) { const k = (y * bmp.width + x) * 4; r += px[k]; gg += px[k + 1]; b += px[k + 2]; n++; } return [r / n, gg / n, b / n]; };
        return { sky: band(0, 0.22), all: band(0, 1) };
      }, shot);
      rows.push({ day, phase, ...v });
    }
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    let worstJump = 0, worstAt = 0, back = 0, backAt = 0, runMax = -1;
    const steps = [];
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      const dj = Math.max(...[0, 1, 2].map((k) => Math.abs(b.sky[k] - a.sky[k])), ...[0, 1, 2].map((k) => Math.abs(b.all[k] - a.all[k])));
      steps.push(dj);
      if (dj > worstJump) { worstJump = dj; worstAt = b.day; }
    }
    // retour vers la nuit : la luminosité de l'image entière repasse sous son maximum déjà atteint, de la nuit jusqu'au
    // début de la phase « jour » (ensuite, le reflet de l'aube sur la couronne s'efface : ce n'est pas un retour en arrière)
    const firstDay = rows.findIndex((r) => r.phase === 'jour');
    let backAfter = 0;
    { let m = -1; for (const r of rows) { const L = lum(r.all); m = Math.max(m, L); if (r.phase === 'jour') backAfter = Math.max(backAfter, m - L); } }
    for (const r of rows.slice(0, firstDay < 0 ? rows.length : firstDay + 1)) {
      const L = lum(r.all);
      if (L > runMax) runMax = L;
      if (runMax - L > back) { back = runMax - L; backAt = r.day; }
    }
    const sorted = steps.slice().sort((x, y) => x - y), med = sorted[Math.floor(sorted.length / 2)];
    const wrapStep = steps[days.indexOf(0) - 1];
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'cycle-matin.csv'), 'jour;ciel R;ciel V;ciel B;image R;image V;image B\n' + rows.map((r) => [r.day, ...r.sky, ...r.all].map((x) => (+x).toFixed(3)).join(';')).join('\n') + '\n');
    console.log(`  ${rows.length} pas de ${STEP} (0,86 → 1 → 0,2) ; écart par pas : médiane ${med.toFixed(2)}, pire ${worstJump.toFixed(2)} niveaux au jour ${worstAt}, passage 1 → 0 : ${wrapStep.toFixed(2)}`);
    report('matin sans saut (écart par pas ≤ 3 niveaux)', worstJump <= 3, `pire ${worstJump.toFixed(2)} au jour ${worstAt}`);
    // passage 1 → 0 : pas plus grand que ses voisins (l'aube est alors en pleine montée : les pas voisins bougent aussi)
    const wi = days.indexOf(0) - 1, near = [...steps.slice(wi - 3, wi), ...steps.slice(wi + 1, wi + 4)];
    report('passage 1 → 0 invisible (≤ 1,5 × le plus grand des 6 pas voisins)', wrapStep <= 1.5 * Math.max(...near) + 0.05, `${wrapStep.toFixed(2)} niveaux ; voisins ${near.map((x) => x.toFixed(2)).join(' ')}`);
    report('le matin ne revient pas vers la nuit (luminosité ≤ 1 niveau sous son maximum, jusqu\'au jour)', back <= 1, `recul ${back.toFixed(2)} au jour ${backAt} ; ensuite, en plein jour (information) : ${backAfter.toFixed(2)}`);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'occlusion') {
    // Session 7 : z-buffer de la couronne et du bois. (1) Grille : dans les cases où les fleurs et le bois couvrent au
    // moins le seuil, aucune famille de derrière (lumières du ciel 3, roche 4, tapis 5, plaine 6, brume 7, nuages 8)
    // n'est affichée, sur 40 images avec le vent (cases suivies une image sur deux). (2) Image : scène figée, capture F,
    // puis la même sans les reliefs ni les nuages (B) ; dans les cases couvertes dont les 7 × 7 voisines le sont aussi
    // (hors de la bande de bord, ~2,5 cases, où la règle « rien de plus sombre que derrière » relève la couronne vers ce
    // qui est derrière, et hors du halo), la case ne doit pas changer (on ne devine pas le relief à travers la couronne).
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => { __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.autoQuality = false; __sakura.petalsEnabled = false; __sakura.petals.clear(); });
    await page.waitForTimeout(2500);
    await hideUi(page);
    const only = args[1] && !args[1].startsWith('--') ? args[1].split(',') : null;
    const BEHIND = [3, 4, 5, 6, 7, 8];
    let totalBad = 0, totalCov = 0;
    const lines = [];
    for (const [name, day, az, polar] of [['départ jour', 0.25, 20, 78], ['départ couchant', 0.5, 20, 78], ['départ nuit', 0.78, 20, 78],
      ['ciel jour', 0.25, 20, 86], ['ciel couchant', 0.5, 20, 86], ['contre-jour', 0.48, 'sun', 84]]) {
      if (only && !only.some((o) => name.includes(o))) continue;
      await page.evaluate(([d, a, p]) => { __sakura.freeze(false); __sakura.cycles.day = d; __sakura.view(a === 'sun' ? __sakura.sunCameraAz() : a, p); }, [day, az, polar]);
      await page.waitForTimeout(2500);
      const g = await page.evaluate(async (BEHIND) => {
        let bad = 0, cov = 0, frames = 0;
        const ex = [];
        for (let f = 0; f < 40; f++) {
          await __sakura.nextFrame(); await __sakura.nextFrame();
          const R = __sakura.readCells(), F = __sakura.readFrontCells();
          for (let k = 0; k < R.cat.length; k++) {
            if (F.flower[k] + F.wood[k] < F.threshold) continue;
            cov++;
            if (BEHIND.includes(R.cat[k]) && R.glyph[k]) { bad++; if (ex.length < 4) ex.push(`${k}:${R.cat[k]}`); }
          }
          frames++;
        }
        return { bad, cov: cov / frames, frames, ex };
      }, BEHIND);
      totalBad += g.bad; totalCov += g.cov;
      // image : avec / sans reliefs ni nuages, scène figée
      await page.evaluate(() => __sakura.freeze(true));
      const settle = () => page.evaluate(async () => { for (let i = 0; i < 25; i++) await __sakura.nextFrame(); });
      await settle();
      const shotF = (await page.screenshot()).toString('base64');
      const front = await page.evaluate(() => { const F = __sakura.readFrontCells(), R = __sakura.readCells(); return { f: Array.from(F.flower), w: Array.from(F.wood), t: F.threshold, g: Array.from(R.glyph) }; });
      await page.evaluate(() => { __sakura.debug.reliefs(false); __sakura.debug.nuages(false); });
      await settle();
      const shotB = (await page.screenshot()).toString('base64');
      front.gB = await page.evaluate(() => Array.from(__sakura.readCells().glyph));
      await page.evaluate(() => { __sakura.debug.reliefs(true); __sakura.debug.nuages(true); __sakura.freeze(false); });
      if (args.includes('--dump')) {
        const tag = name.replace(/[^a-z]+/gi, '-');
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, `occlusion-${tag}-F.png`), Buffer.from(shotF, 'base64'));
        fs.writeFileSync(path.join(OUT, `occlusion-${tag}-B.png`), Buffer.from(shotB, 'base64'));
      }
      const im = await page.evaluate(async ([shotF, shotB, FR]) => {
        const cvs = document.getElementById('view');
        const dpr = cvs.width / cvs.clientWidth;
        const G = __sakura.debug.grille();
        const decode = async (b64) => {
          const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
          const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
          const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0);
          return { px: g.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width };
        };
        const r = cvs.getBoundingClientRect();
        const lumCells = (img) => {
          const L = new Float32Array(G.cols * G.rows);
          for (let row = 0; row < G.rows; row++) for (let col = 0; col < G.cols; col++) {
            let s = 0, n = 0;
            for (let j = 0; j < G.ch; j++) {
              const y = Math.round(r.top + (cvs.height - 1 - (G.oy + row * G.ch + j)) / dpr);
              for (let i = 0; i < G.cw; i++) {
                const x = Math.round(r.left + (G.ox + col * G.cw + i) / dpr), k = (y * img.w + x) * 4;
                s += 0.2126 * img.px[k] + 0.7152 * img.px[k + 1] + 0.0722 * img.px[k + 2]; n++;
              }
            }
            L[row * G.cols + col] = s / n;
          }
          return L;
        };
        const LF = lumCells(await decode(shotF)), LB = lumCells(await decode(shotB));
        const covd = (c, rr) => (c < 0 || rr < 0 || c >= G.cols || rr >= G.rows ? false : FR.f[rr * G.cols + c] + FR.w[rr * G.cols + c] >= FR.t);
        let n = 0, changed = 0, worst = 0, glyphOnly = 0;
        const ex = [];
        for (let row = 0; row < G.rows; row++) for (let col = 0; col < G.cols; col++) {
          let inner = true;
          for (let j = -3; j <= 3 && inner; j++) for (let i = -3; i <= 3; i++) if (!covd(col + i, row + j)) { inner = false; break; }
          if (!inner) continue;
          const d = Math.abs(LF[row * G.cols + col] - LB[row * G.cols + col]);
          // une case dont le glyphe lui-même change (contour de la couronne tourné vers un trou devenu ciel, rond suivi
          // dans le temps) n'est pas de la transparence : comptée à part
          const k = row * G.cols + col;
          if (FR.g[k] !== FR.gB[k]) { if (d > 3) glyphOnly++; continue; }
          n++; if (d > 3) { changed++; if (ex.length < 6) ex.push([col, G.rows - 1 - row, +d.toFixed(1)]); } worst = Math.max(worst, d);
        }
        return { n, changed, worst, ex, glyphOnly };
      }, [shotF, shotB, front]);
      const line = `${name.padEnd(16)} cases couvertes (≥ ${front.t}) : ${g.cov.toFixed(0)} par image ; famille de derrière affichée : ${g.bad} sur ${g.frames} images${g.ex.length ? ' (' + g.ex.join(' ') + ')' : ''} ; ` +
        `image sans reliefs ni nuages : ${im.changed} / ${im.n} cases intérieures changent de plus de 3 niveaux (pire ${im.worst.toFixed(1)})` +
        (im.ex.length ? ` ; ex. (colonne, ligne depuis le haut, écart) ${im.ex.map((e) => e.join(',')).join(' ')}` : '') +
        ` ; glyphe changé (hors mesure) : ${im.glyphOnly}`;
      console.log('  ' + line);
      lines.push(line);
      report(`${name} : z-buffer de la couronne et du bois (0 case de derrière, intérieur inchangé sans relief)`, g.bad === 0 && im.changed === 0, `${g.bad} cases ; ${im.changed} / ${im.n}`);
    }
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'occlusion.txt'), lines.join('\n') + '\n');
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'contours') {
    // Contours sombres (session 6) : règle « rien ne dessine plus sombre que ce qui est derrière ». Scène figée,
    // pétales en vol ; image F, puis la même sans l'arbre ni les pétales (image B, le fond voisin). Dans une bande
    // de 2 cases autour de la couronne et des pétales, là où le fond est le ciel ou le lointain (≥ 40 m), la
    // luminosité moyenne de chaque case de F ne doit pas descendre sous celle de B (écart en niveaux 0–255).
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => { __sakura.cycles.bloom = 0.55; __sakura.cycles.paused = true; __sakura.autoQuality = false; });
    await page.waitForTimeout(2500);
    await hideUi(page);
    const only = args[1] && !args[1].startsWith('--') ? args[1].split(',') : null;
    const LIMIT = 3;
    for (const [day, name] of [[0.25, 'jour'], [0.5, 'couchant'], [0.78, 'nuit']]) {
      if (only && !only.includes(name)) continue;
      await page.evaluate((d) => { __sakura.freeze(false); __sakura.cycles.day = d; __sakura.petals.clear(); }, day);
      const vp = page.viewportSize();
      // pétales en vol : secousses de la couronne, puis la scène est figée
      for (let i = 0; i < 6; i++) { await page.mouse.click(vp.width * (0.36 + 0.06 * i), vp.height * 0.33); await page.waitForTimeout(120); }
      await page.waitForTimeout(900);
      // captures d'écran réelles (la copie du canvas WebGL serait vide sans preserveDrawingBuffer), décodées dans la page
      await page.evaluate(() => __sakura.freeze(true));
      const settle = () => page.evaluate(async () => { for (let i = 0; i < 25; i++) await __sakura.nextFrame(); });
      await settle();
      const shotF = (await page.screenshot()).toString('base64');
      const cellsF = await page.evaluate(() => { const R = __sakura.readCells(); return { glyph: Array.from(R.glyph), cat: Array.from(R.cat), oriented: Array.from(R.oriented) }; });
      await page.evaluate(() => {
        for (const m of [__sakura.tree.wood, __sakura.tree.blossoms]) if (m) m.visible = false;
        if (__sakura.debug.petales) __sakura.debug.petales(false); else __sakura.petals.mesh.visible = false;
      });
      await settle();
      const shotB = (await page.screenshot()).toString('base64');
      const depthB = await page.evaluate(() => Array.from(__sakura.readDepthCells()));
      await page.evaluate(() => {
        for (const m of [__sakura.tree.wood, __sakura.tree.blossoms]) if (m) m.visible = true;
        if (__sakura.debug.petales) __sakura.debug.petales(true); else __sakura.petals.mesh.visible = true;
        __sakura.freeze(false);
      });
      const r = await page.evaluate(async ([shotF, shotB, R, D]) => {
        // géométrie de la grille en px CSS (= px de l'écran en DPR 1) ; versions d'avant : déduite de la taille du canvas
        const cvs = document.getElementById('view');
        const dpr = cvs.width / cvs.clientWidth;
        const G0 = __sakura.debug.grille ? __sakura.debug.grille() : (() => {
          const st = __sakura.stats, cw = Math.floor(cvs.width / st.cols), ch = Math.floor(cvs.height / st.rows);
          return { cols: st.cols, rows: st.rows, cw, ch, ox: Math.floor((cvs.width - st.cols * cw) / 2), oy: Math.floor((cvs.height - st.rows * ch) / 2) };
        })();
        const G = G0;
        const decode = async (b64) => {
          const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
          const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
          const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0);
          return { px: g.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
        };
        const lumCells = (img) => {
          const L = new Float32Array(G.cols * G.rows);
          const r = cvs.getBoundingClientRect();
          let all = 0;
          for (let row = 0; row < G.rows; row++) for (let col = 0; col < G.cols; col++) {
            let s = 0, n = 0;
            for (let j = 0; j < G.ch; j++) {
              const y = Math.round(r.top + (cvs.height - 1 - (G.oy + row * G.ch + j)) / dpr);
              for (let i = 0; i < G.cw; i++) {
                const x = Math.round(r.left + (G.ox + col * G.cw + i) / dpr), k = (y * img.w + x) * 4;
                s += 0.2126 * img.px[k] + 0.7152 * img.px[k + 1] + 0.0722 * img.px[k + 2]; n++;
              }
            }
            L[row * G.cols + col] = s / n; all += s / n;
          }
          L.mean = all / (G.cols * G.rows);
          return L;
        };
        const LF = lumCells(await decode(shotF)), LB = lumCells(await decode(shotB));
        const n = G.cols * G.rows, M = new Uint8Array(n);
        let petalsN = 0, diffAll = 0;
        for (let k = 0; k < n; k++) {
          diffAll += Math.abs(LF[k] - LB[k]);
          if (R.oriented[k]) { M[k] = 2; petalsN++; } else if (R.glyph[k] && R.cat[k] === 0) M[k] = 1;
        }
        const at = (c, rr) => (c < 0 || rr < 0 || c >= G.cols || rr >= G.rows ? 0 : M[rr * G.cols + c]);
        const out = { crown: [], petal: [] };
        for (let row = 0; row < G.rows; row++) for (let col = 0; col < G.cols; col++) {
          const k = row * G.cols + col;
          if (!(D[k] < 0 || D[k] >= 40)) continue; // fond : ciel ou lointain
          // bande : à 2 cases ou moins d'une case de couronne / de pétale, sans être au cœur de la couronne
          let nearC = false, nearP = false, inner = true;
          for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
            const m = at(col + i, row + j);
            if (m === 1) nearC = true; else if (m === 2) nearP = true;
            if (m !== 1) inner = false;
          }
          if (inner) continue;
          const d = LB[k] - LF[k];
          // la bande : les cases autour ET les cases de bord de la couronne (ou du pétale) elles-mêmes ;
          // les cases de bord de la couronne sont aussi comptées à part (information)
          if (M[k] === 1) (out.edge ||= []).push(d);
          if (M[k] === 2 || nearP) out.petal.push(d); else if (M[k] === 1 || nearC) out.crown.push(d);
          if (d > 3) (out.bad ||= []).push([col, row, +d.toFixed(1), nearP ? 'p' : 'c']);
        }
        const stat = (a) => {
          const s = a.slice().sort((x, y) => x - y);
          return { n: s.length, over: s.filter((d) => d > 3).length, mean: s.reduce((t, d) => t + Math.max(d, 0), 0) / Math.max(s.length, 1),
            p99: s.length ? s[Math.floor(s.length * 0.99)] : 0, worst: s.length ? s[s.length - 1] : 0 };
        };
        return { crown: stat(out.crown), petal: stat(out.petal), edge: stat(out.edge || []), petalsN, meanF: LF.mean, meanB: LB.mean, diffAll: diffAll / n, bad: out.bad || [], G };
      }, [shotF, shotB, cellsF, depthB]);
      if (args.includes('--dump')) {
        // diagnostic : les deux captures et les cases plus sombres que le fond (colonne, ligne depuis le bas, écart)
        fs.writeFileSync(path.join(OUT, `contours-${name}-F.png`), Buffer.from(shotF, 'base64'));
        fs.writeFileSync(path.join(OUT, `contours-${name}-B.png`), Buffer.from(shotB, 'base64'));
        fs.writeFileSync(path.join(OUT, `contours-${name}.json`), JSON.stringify({ G: r.G, bad: r.bad }));
      }
      console.log(`     ${name} : luminosité moyenne F ${r.meanF.toFixed(1)}, B ${r.meanB.toFixed(1)}, |F − B| moyen par case ${r.diffAll.toFixed(2)} (contrôle : les deux images diffèrent)`);
      console.log(`     ${name} : cases de bord de la couronne (information) : ${r.edge.n}, ${r.edge.over} plus sombres que le fond de > 3 niveaux, p99 ${r.edge.p99.toFixed(1)}`);
      for (const [k, label] of [['crown', 'couronne'], ['petal', 'pétales']]) {
        const s = r[k];
        report(`${name} : bande de 2 cases autour ${k === "crown" ? "de la couronne" : "des pétales"}, jamais plus sombre que le fond voisin (p99 de l'écart ≤ ${LIMIT})`,
          s.p99 <= LIMIT, `${s.n} cases (fond : ciel ou lointain), ${s.over} plus sombres de > 3 niveaux (${(100 * s.over / Math.max(s.n, 1)).toFixed(1)} %), `
          + `écart moyen ${s.mean.toFixed(2)}, p99 ${s.p99.toFixed(1)}, pire ${s.worst.toFixed(1)}${k === 'petal' ? `, ${r.petalsN} cases de pétales` : ''}`);
      }
    }
    await hideUi(page, false);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'pulse') {
    // Pulsation des ronds des fleurs (session 6) : variation du diamètre affiché d'une image à l'autre, pour les ronds
    // de l'atlas (taille du palier) comme pour les ronds au rayon continu, sur la même règle : moyenne de |Δ diamètre|
    // (px) entre deux images, et part des variations d'au moins 0,5 px (un saut visible). À caméra fixe (brise), puis
    // en rotation AFK à pas fixe, le long de la source suivie par le rendu (case d'où vient sa mémoire).
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 78); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.petalsEnabled = false; __sakura.petals.clear(); __sakura.autoQuality = false; });
    await page.waitForTimeout(2500);
    const runs = args.includes('--runs') ? Math.max(1, +args[args.indexOf('--runs') + 1]) : 1;
    const only = args[1] && !args[1].startsWith('--') ? args[1].split(',') : null;
    for (const [day, name] of [[0.25, 'jour'], [0.5, 'couchant'], [0.78, 'nuit']]) {
      if (only && !only.includes(name)) continue;
      for (const rotate of [false, true]) {
        const res = [];
        for (let run = 0; run < runs; run++) {
          res.push(await page.evaluate(async ([day, rotate]) => {
            __sakura.cycles.day = day;
            if (rotate) { __sakura.afk = true; __sakura.afkFixedDt = 1 / 60; __sakura.setManualAfk(true); }
            await new Promise((r) => setTimeout(r, rotate ? 4500 : 1500));
            const info = __sakura.shapeInfo();
            const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
            const chars = __sakura.readCells().chars;
            const sizeOf = chars.map((c) => (info.dotChars[c] !== undefined ? info.pitch * info.dot[info.dotChars[c]] : -1));
            const diam = () => {
              const R = __sakura.readCells(), I = __sakura.readIntensityCells();
              const d = new Float32Array(R.glyph.length).fill(-1);
              for (let k = 0; k < d.length; k++) {
                if (!R.glyph[k] || R.cat[k] !== 0 || R.oriented[k]) continue;
                if (info.sdf) d[k] = info.pitch * (info.dot[0] + (info.dot[info.dot.length - 1] - info.dot[0]) * sm(0.2, 0.9, I[k]));
                else d[k] = sizeOf[R.glyph[k] - 1];
              }
              return d;
            };
            let prev = null, n = 0, sum = 0, big = 0, huge = 0, appear = 0;
            for (let f = 0; f < 90; f++) {
              await __sakura.nextFrame();
              const d = diam();
              const src = rotate ? __sakura.readCoverCells().source : null;
              if (prev) {
                for (let k = 0; k < d.length; k++) {
                  const s = rotate ? src[k] : k;
                  if (s < 0) continue;
                  if (d[k] >= 0 && prev[s] >= 0) { const dd = Math.abs(d[k] - prev[s]); sum += dd; n++; if (dd >= 0.5) big++; if (dd >= 1) huge++; }
                  else if ((d[k] >= 0) !== (prev[s] >= 0)) appear++;
                }
              }
              prev = d;
            }
            if (rotate) { __sakura.setManualAfk(false); __sakura.afk = false; __sakura.afkFixedDt = 0; }
            return { pairs: n, mean: sum / Math.max(n, 1), big: big / Math.max(n, 1), huge: huge / Math.max(n, 1), appear: appear / Math.max(n, 1) };
          }, [day, rotate]));
        }
        const worst = (k) => Math.max(...res.map((r) => r[k])), mean = (k) => res.reduce((s, r) => s + r[k], 0) / res.length;
        console.log(`     ${name}, ${rotate ? 'rotation AFK' : 'caméra fixe '} : |Δ diamètre| ${worst('mean').toFixed(3)} / ${mean('mean').toFixed(3)} px, `
          + `sauts ≥ 0,5 px ${(100 * worst('big')).toFixed(2)} / ${(100 * mean('big')).toFixed(2)} %, ≥ 1 px ${(100 * worst('huge')).toFixed(2)} / ${(100 * mean('huge')).toFixed(2)} %, rond qui naît ou s'éteint ${(100 * worst('appear')).toFixed(2)} / ${(100 * mean('appear')).toFixed(2)} % `
          + `(pire / moyenne, ${runs} passage(s), ${res[0].pairs} paires)`);
      }
    }
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'palette') {
    // Le rose reste l'élément le plus lumineux : luminance des glyphes par famille (couleur réelle, avant halo)
    const { page, ctx, log } = await open(browser, { seed: 'sakura', width: 1600, height: 900 });
    await grow(page);
    await page.evaluate(() => { __sakura.view(20, 78); __sakura.cycles.bloom = 0.4; __sakura.cycles.paused = true; __sakura.petalsEnabled = false; __sakura.petals.clear(); });
    await page.waitForTimeout(2500);
    const names = ['fleurs', 'bois', 'herbe', 'ciel', 'roche', 'tapis', 'plaine', 'brume', 'nuages'];
    for (const [day, name, strict] of [[0.25, 'jour', true], [0.78, 'nuit', true], [0.5, 'couchant', false]]) {
      await page.evaluate((d) => { __sakura.cycles.day = d; }, day);
      await page.waitForTimeout(700);
      const L = await page.evaluate(() => {
        const R = __sakura.readCellsColor();
        const by = {};
        for (let k = 0; k < R.glyph.length; k++) {
          if (!R.glyph[k] || R.oriented[k]) continue;
          const c = R.color, y = 0.2126 * c[k * 4] + 0.7152 * c[k * 4 + 1] + 0.0722 * c[k * 4 + 2];
          (by[R.cat[k]] ||= []).push(y);
        }
        const q = (a, p) => { a.sort((x, y) => x - y); return a[Math.floor((a.length - 1) * p)]; };
        const out = {};
        for (const [cat, a] of Object.entries(by)) if (a.length > 30) out[cat] = { p50: q(a, 0.5), p90: q(a, 0.9), n: a.length };
        return out;
      });
      const pink = L[0]?.p50 ?? 0;
      const worst = [1, 2, 4, 6].filter((c) => L[c]).map((c) => [names[c], L[c].p90]).sort((a, b) => b[1] - a[1]);
      const detail = Object.entries(L).map(([c, v]) => `${names[c]} p50 ${v.p50.toFixed(0)} p90 ${v.p90.toFixed(0)}`).join(', ');
      if (strict) report(`${name} : le rose reste le plus lumineux (p90 du décor < p50 des fleurs)`, worst.length > 0 && worst[0][1] < pink, detail);
      else console.log(`     ${name} (information) : ${detail}`);
    }
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'a11y') {
    // mouvement réduit (PC 1280×720 : le site ne vise pas le mobile)
    const { page, ctx, log } = await open(browser, { seed: 'hanami', width: 1280, height: 720, reducedMotion: 'reduce' });
    await page.waitForTimeout(2500);
    const s = await page.evaluate(() => __sakura.stats);
    report('mouvement réduit : pousse quasi instantanée', s.state === 'grown', s.state);
    await page.screenshot({ path: path.join(OUT, 'mouvement-reduit.png') });
    await page.mouse.click(30, 120);
    const sh = await page.evaluate(() => __sakura.U.uShake.value.length());
    report('mouvement réduit : pas de secousse', sh === 0, `secousse ${sh}`);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'config') {
    // réglages cassés : la page doit démarrer avec les défauts et afficher un message discret
    const src = fs.readFileSync(path.join(root, 'sakura-ascii.html'), 'utf8');
    // (session 6 : les pétales sont des formes dessinées ; une ligne cassée reste une valeur invalide)
    const glyphLine = 'PETAL_GLYPHS: ["─", "╲", "│", "╱", "∙", "•"]';
    if (!src.includes(glyphLine)) throw new Error('ligne PETAL_GLYPHS introuvable');
    const cases = [
      // virgule retirée après FONT_SIZE (quelle que soit sa valeur) : erreur de syntaxe dans le bloc
      ['erreur-de-syntaxe', src.replace(/(FONT_SIZE: \d+),/, '$1')],
      ['valeurs-invalides', src.replace(glyphLine, 'PETAL_GLYPHS: ["-", "\\~", "|", "/", "~", "*", "x"]').replace('GLOW: 0.35,', 'GLOW: "fort",')],
    ];
    for (const [label, html] of cases) {
      const f = path.join(OUT, `config-${label}.html`);
      fs.writeFileSync(f, html);
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(f).href + '#seed=sakura');
      await page.waitForFunction(() => window.__sakura && __sakura.stats.state !== 'generating', null, { timeout: 30000 });
      await page.waitForTimeout(800);
      const notice = await page.evaluate(() => { const n = document.getElementById('notice'); return n.hidden ? '' : n.textContent; });
      await page.screenshot({ path: path.join(OUT, `config-${label}.png`) });
      report(`réglages : ${label} → défauts + message`, notice.length > 0, notice);
      await ctx.close();
    }
  } else if (mode === 'controls') {
    const { page, ctx, log } = await open(browser, { seed: 'partage' });
    await grow(page);
    const nodesA = await page.evaluate(() => __sakura.stats.nodes);
    // R : nouvel arbre, nouvelle graine dans l'URL
    await page.keyboard.press('r');
    await page.waitForFunction(() => __sakura.stats.seed !== 'partage' && __sakura.stats.state === 'growing', null, { timeout: 20000 });
    const seedR = await page.evaluate(() => __sakura.stats.seed);
    report('touche R : nouvel arbre', seedR !== 'partage' && (await page.evaluate(() => location.hash)).includes(seedR), seedR);
    // bouton discret
    await page.click('#regrow');
    await page.waitForFunction((s) => __sakura.stats.seed !== s && __sakura.stats.state === 'growing', seedR, { timeout: 20000 });
    report('bouton « nouvel arbre »', true, await page.evaluate(() => __sakura.stats.seed));
    // graine partagée : revenir à #seed=partage redonne le même arbre
    await page.evaluate(() => { location.hash = '#seed=partage'; });
    await page.waitForFunction(() => __sakura.stats.seed === 'partage' && __sakura.stats.state !== 'generating' && __sakura.stats.state !== 'withering', null, { timeout: 20000 });
    report('#seed= partagé → même arbre', (await page.evaluate(() => __sakura.stats.nodes)) === nodesA, `${nodesA} nœuds`);
    await grow(page);
    // glisser : la caméra tourne ; molette : zoom borné
    const vp = page.viewportSize();
    const camPos = () => page.evaluate(() => { const c = __sakura.cameraState; return c; });
    const before = await camPos();
    await page.mouse.move(vp.width * 0.5, vp.height * 0.5);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(vp.width * 0.5 + i * 25, vp.height * 0.5);
    await page.mouse.up();
    await page.waitForTimeout(800);
    const after = await camPos();
    report('glisser : la caméra tourne', Math.abs(after.az - before.az) > 10, `azimut ${before.az.toFixed(0)}° → ${after.az.toFixed(0)}°`);
    for (let i = 0; i < 25; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(20); }
    await page.waitForTimeout(800);
    const zin = await camPos();
    for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(20); }
    await page.waitForTimeout(800);
    const zout = await camPos();
    report('molette : zoom dans les limites', zin.dist >= zin.min - 0.01 && zout.dist <= zout.max + 0.01 && zout.dist > zin.dist, `${zin.dist.toFixed(1)} m ↔ ${zout.dist.toFixed(1)} m (bornes ${zin.min.toFixed(1)}–${zout.max.toFixed(1)})`);
    // F et H
    await page.keyboard.press('f');
    await page.waitForTimeout(700);
    const fps = await page.evaluate(() => { const e = document.getElementById('fps'); return e.hidden ? '' : e.textContent; });
    report('touche F : compteur FPS', fps.includes('fps'), fps.trim());
    const helpHidden0 = await page.evaluate(() => document.getElementById('help').classList.contains('hidden'));
    await page.keyboard.press('h');
    const helpHidden1 = await page.evaluate(() => document.getElementById('help').classList.contains('hidden'));
    report('touche H : aide', helpHidden0 !== helpHidden1, `masquée ${helpHidden0} → ${helpHidden1}`);
    await page.screenshot({ path: path.join(OUT, 'controles-fps-aide.png') });
    // redimensionnement à chaud
    const g0 = await page.evaluate(() => `${__sakura.stats.cols}×${__sakura.stats.rows}`);
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForTimeout(600);
    const g1 = await page.evaluate(() => `${__sakura.stats.cols}×${__sakura.stats.rows}`);
    await page.screenshot({ path: path.join(OUT, 'redimensionne-1000x700.png') });
    report('redimensionnement : la grille suit', g0 !== g1, `${g0} → ${g1}`);
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'afk') {
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    const vp = page.viewportSize();
    await page.mouse.move(vp.width * 0.5, vp.height * 0.95);
    // suit l'azimut image par image pendant ms millisecondes
    const track = (ms) => page.evaluate(async (ms) => {
      const out = []; const t0 = performance.now(); let last = t0;
      while (performance.now() - t0 < ms) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        const c = __sakura.cameraState;
        // appDt : durée de l'image vue par l'application (celle qui fait avancer la rotation)
        out.push({ t: now - t0, dt: now - last, appDt: Math.min(100, __sakura.stats.frameMs), az: c.az, dist: c.dist, speed: __sakura.afkState.speed });
        last = now;
      }
      return out;
    }, ms);
    const stepsOf = (s) => s.slice(1).map((p, i) => { let d = p.az - s[i].az; if (d > 180) d -= 360; if (d < -180) d += 360; return Math.abs(d); });
    // 1. automatique : délai court pour le test, puis démarrage progressif
    await page.evaluate(() => { __sakura.view(20, 78); __sakura.afkSeconds = 2; __sakura.afk = true; });
    await page.waitForTimeout(800);
    const wait = await track(1000);
    const startRamp = await track(4500);
    const st = stepsOf(startRamp);
    const stable0 = stepsOf(wait).every((d) => d < 1e-3);
    const vMax = Math.max(...startRamp.map((s) => s.speed));
    report('AFK auto : rien avant le délai', stable0, `azimut ${wait[0].az.toFixed(2)}° → ${wait[wait.length - 1].az.toFixed(2)}°`);
    const firstMove = startRamp.findIndex((s) => s.speed > 0.05);
    // chaque pas d'angle doit correspondre à la vitesse du moment × la durée de l'image : une image
    // lente du navigateur fait un grand pas sans être un à-coup ; un saut de caméra, lui, dépasserait.
    // La vitesse commandée, elle, doit monter sans sauter.
    const excess = st.map((d, i) => d - (startRamp[i + 1].speed * startRamp[i + 1].appDt / 1000) * 1.3 - 0.02);
    const speeds = startRamp.map((s) => s.speed);
    const smoothStart = excess.every((e) => e <= 0) && speeds.every((v, i) => i === 0 || v - speeds[i - 1] <= 0.6);
    report('AFK auto : démarrage progressif', firstMove >= 0 && vMax > 3 && smoothStart && st[Math.max(0, firstMove)] < 0.05,
      `vitesse 0 → ${vMax.toFixed(2)}°/s, pas maximal ${Math.max(...st).toFixed(3)}°/image (image la plus longue ${Math.max(...startRamp.map((s) => s.appDt)).toFixed(0)} ms), écart maximal au pas attendu ${Math.max(...excess).toFixed(3)}°`);
    // 2. un mouvement de souris rend la main : arrêt progressif, sans saut
    await page.mouse.move(vp.width * 0.52, vp.height * 0.94);
    // (le délai de test étant de 2 s, la rotation reprendrait ensuite : on observe 1,6 s)
    const stop = await track(1600);
    const sp = stepsOf(stop);
    const dists = stop.map((s) => s.dist);
    const tStop = stop.find((s) => s.speed === 0)?.t;
    report('AFK auto : la souris rend la main, sans saut', tStop !== undefined && Math.max(...sp) <= Math.max(...st) * 1.05 && Math.max(...dists) - Math.min(...dists) < 0.01,
      `vitesse ${stop[0].speed.toFixed(2)}°/s → arrêt en ${tStop?.toFixed(0)} ms, pas maximal ${Math.max(...sp).toFixed(3)}°/image, distance constante`);
    // 3. manuel : le bouton lance la rotation et bloque tout le reste
    await page.evaluate(() => { __sakura.afkSeconds = 30; });
    await page.click('#afk');
    const before = await page.evaluate(() => ({ seed: __sakura.stats.seed, paused: __sakura.cycles.paused, speed: __sakura.cycles.speed, day: __sakura.cycles.dayPhaseName, bloom: __sakura.cycles.bloomPhaseName, lastClick: __sakura.stats.lastClick, pressed: document.getElementById('afk').getAttribute('aria-pressed'), label: document.getElementById('afk').textContent }));
    await page.waitForTimeout(2500);
    for (const k of ['r', ' ', '+', '-', 'n', 'b']) await page.keyboard.press(k);
    await page.mouse.click(vp.width * 0.08, vp.height * 0.12);
    const d0 = (await page.evaluate(() => __sakura.cameraState)).dist;
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(20); }
    await page.mouse.move(vp.width * 0.3, vp.height * 0.4); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(vp.width * 0.3 + i * 30, vp.height * 0.4);
    await page.mouse.up();
    for (let i = 0; i <= 12; i++) { await page.mouse.move(vp.width * (0.3 + i * 0.03), vp.height * 0.3); await page.waitForTimeout(16); }
    await page.click('#regrow', { force: true }).catch(() => {});
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ seed: __sakura.stats.seed, paused: __sakura.cycles.paused, speed: __sakura.cycles.speed, day: __sakura.cycles.dayPhaseName, bloom: __sakura.cycles.bloomPhaseName, lastClick: __sakura.stats.lastClick, gust: __sakura.U.uGust.value.reduce((s, g) => s + g.w, 0), rot: __sakura.afkState.speed }));
    const d1 = (await page.evaluate(() => __sakura.cameraState)).dist;
    report('AFK manuel : bouton actif et visible', before.pressed === 'true' && before.label.includes('actif'), before.label);
    report('AFK manuel : touches, clics, molette, glisser, vent et nouvel arbre bloqués',
      after.seed === before.seed && after.paused === before.paused && after.speed === before.speed && after.day === before.day && after.bloom === before.bloom && after.lastClick === before.lastClick && Math.abs(d1 - d0) < 0.05 && after.gust === 0,
      JSON.stringify({ avant: before, après: after, dist: [d0.toFixed(2), d1.toFixed(2)] }));
    report('AFK manuel : la caméra tourne', after.rot > 3, `${after.rot.toFixed(2)}°/s`);
    await page.mouse.move(vp.width * 0.6, vp.height * 0.6);
    await page.waitForTimeout(1200);
    const still = await page.evaluate(() => __sakura.afkState);
    report('AFK manuel : la souris ne le quitte pas', still.manual && still.speed > 3, JSON.stringify(still));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2000);
    const out = await page.evaluate(() => ({ s: __sakura.afkState, pressed: document.getElementById('afk').getAttribute('aria-pressed'), regrow: document.getElementById('regrow').disabled }));
    report('AFK manuel : Échap rend la main', !out.s.manual && out.s.speed === 0 && out.pressed === 'false' && !out.regrow, JSON.stringify(out));
    await page.click('#afk'); await page.waitForTimeout(300); await page.click('#afk');
    report('AFK manuel : le bouton le quitte aussi', !(await page.evaluate(() => __sakura.afkState.manual)));
    await page.screenshot({ path: path.join(OUT, 'afk.png') });
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'seed') {
    // graine modifiable : double-clic → champ, Entrée plante, Échap / clic ailleurs annule,
    // aucun raccourci pendant la saisie, saisie invalide refusée, bloquée en mode AFK manuel
    const { page, ctx, log } = await open(browser, { seed: 'sakura' });
    await grow(page);
    const vp = page.viewportSize();
    const snap = () => page.evaluate(() => ({
      seed: __sakura.stats.seed, paused: __sakura.cycles.paused, speed: __sakura.cycles.speed, day: __sakura.cycles.dayPhaseName,
      bloom: __sakura.cycles.bloomPhaseName, fps: !document.getElementById('fps').hidden, help: document.getElementById('help').classList.contains('hidden'),
      lastClick: __sakura.stats.lastClick, hash: location.hash, editing: __sakura.hud.editingSeed,
    }));
    const inputState = () => page.evaluate(() => {
      const i = document.querySelector('#seed input');
      return i ? { value: i.value, focused: document.activeElement === i, selStart: i.selectionStart, selEnd: i.selectionEnd, invalid: i.classList.contains('invalid'), hint: document.querySelector('#seed .seed-hint').textContent } : null;
    });
    await page.dblclick('#seed');
    const opened = await inputState();
    report('double-clic : champ éditable, graine sélectionnée', opened && opened.focused && opened.value === 'sakura' && opened.selStart === 0 && opened.selEnd === 6, JSON.stringify(opened));
    const s0 = await snap();
    // toutes les lettres de raccourci, plus espace, + et -
    await page.keyboard.type('r bnfh+-=?');
    const s1 = await snap();
    report('saisie : aucun raccourci déclenché (R, Espace, +, -, N, B, F, H)',
      ['seed', 'paused', 'speed', 'day', 'bloom', 'fps', 'help', 'hash'].every((k) => s0[k] === s1[k]) && s1.editing, JSON.stringify({ avant: s0, après: s1 }));
    await page.keyboard.press('Control+A');
    await page.keyboard.type('hz543u');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => __sakura.stats.seed === 'hz543u', null, { timeout: 10000 }).catch(() => {});
    const s2 = await snap();
    report('Entrée : l’arbre de la graine pousse, URL à jour', s2.seed === 'hz543u' && s2.hash === '#seed=hz543u' && !s2.editing && (await page.evaluate(() => document.querySelector('#seed').textContent)) === 'graine hz543u', JSON.stringify(s2));
    // Échap annule
    await page.dblclick('#seed');
    await page.keyboard.type('autre');
    await page.keyboard.press('Escape');
    const s3 = await snap();
    report('Échap : annule', s3.seed === 'hz543u' && !s3.editing && s3.hash === '#seed=hz543u');
    // clic ailleurs : annule, sans secouer l'arbre
    await page.evaluate(() => { __sakura.finishGrowth(); });
    await page.dblclick('#seed');
    await page.keyboard.type('encore');
    const before = await snap();
    await page.mouse.click(vp.width * 0.08, vp.height * 0.12);
    await page.waitForTimeout(150);
    const s4 = await snap();
    // contre-épreuve : le même clic, sans saisie ouverte, secoue bien l'arbre
    await page.mouse.click(vp.width * 0.08, vp.height * 0.12);
    const s4b = await snap();
    report('clic ailleurs : annule, sans secousse', s4.seed === 'hz543u' && !s4.editing && s4.lastClick === before.lastClick && s4b.lastClick === 'shake', JSON.stringify({ lastClick: [before.lastClick, s4.lastClick, s4b.lastClick] }));
    // saisies invalides : vide, trop longue → refusées, le champ reste ouvert
    await page.dblclick('#seed');
    await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    const empty = await inputState();
    await page.keyboard.type('x'.repeat(33));
    await page.keyboard.press('Enter');
    const long = await inputState();
    await page.screenshot({ path: path.join(OUT, 'graine-refusee.png'), clip: { x: vp.width - 700, y: 0, width: 700, height: 80 } });
    const s5 = await snap();
    report('saisie invalide refusée avec un retour discret', empty?.invalid && empty.hint.includes('vide') && long?.invalid && long.hint.includes('32') && s5.seed === 'hz543u', JSON.stringify({ empty, long: { ...long, value: long?.value.length } }));
    await page.keyboard.press('Escape');
    // mode AFK manuel : double-clic bloqué (open() coupe l'AFK pour les mesures : on le réautorise)
    await page.evaluate(() => { __sakura.afk = true; });
    await page.click('#afk');
    report('mode AFK manuel actif', await page.evaluate(() => __sakura.afkState.manual));
    await page.dblclick('#seed', { force: true });
    const afkEdit = await snap();
    report('mode AFK manuel : double-clic bloqué', !afkEdit.editing && !(await inputState()));
    await page.keyboard.press('Escape');
    // la saisie ouverte se referme si l'on passe en mode AFK
    await page.dblclick('#seed');
    await page.click('#afk');
    report('passage en mode AFK : la saisie se referme', !(await snap()).editing);
    await page.keyboard.press('Escape');
    await page.dblclick('#seed');
    await page.screenshot({ path: path.join(OUT, 'graine-saisie.png'), clip: { x: vp.width - 700, y: 0, width: 700, height: 80 } });
    await page.keyboard.press('Escape');
    report('console sans erreur', log.console.length === 0 && log.pageErrors.length === 0, [...log.console, ...log.pageErrors].join(' | '));
    await ctx.close();
  } else if (mode === 'portrait') {
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      const { page, ctx, log } = await open(browser, { seed: 'yoshino', width: w, height: h });
      await grow(page);
      for (const az of [20, 200]) {
        await page.evaluate((az) => __sakura.view(az, 75), az);
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(OUT, `cadrage-${w}x${h}-${az}.png`) });
      }
      report(`cadrage ${w}×${h}`, log.console.length === 0, log.console.join(' | '));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
