// Continuité du cycle jour/nuit (session 7) : échantillonne le cycle entier à pas fin, passage 1 → 0 compris.
// Échoue si un poids, la couleur du ciel (formule de la passe ciel, recalculée ici dans 6 directions), la lumière
// de la scène ou sa direction sautent d'un pas à l'autre, ou si le matin revient en arrière (nuit → aube → jour).
// Le rendu réel du ciel à travers le passage 1 → 0 est vérifié à l'image par `node tests/verify.mjs cycle`.
import * as THREE from 'three';
import { DEFAULTS } from '../src/config/defaults.js';
import { createSky } from '../src/scene/sky.js';
import { skyPhase, sunPosition } from '../src/scene/sunCourse.js';

const cfg = JSON.parse(JSON.stringify(DEFAULTS));
const U = {
  uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uKey: { value: 0 }, uAmbient: { value: 0 }, uRim: { value: 0 },
  uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() },
};
const sky = createSky(U, cfg);
const SU = sky.skyUniforms;

// couleur du ciel (passe ciel, SKY_GLSL : fond, lueur d'horizon, voile du soleil, couchant, cœur du soleil, lune
// omise ici, nuages en caractères) : même formule, sans les nuages en pixels (désactivés par défaut)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const comp = (c) => (c < 0.62 ? c : 0.62 + 0.38 * (1 - Math.exp(-(c - 0.62) / 0.38)));
function skyColor(dir) {
  const v = (u) => u.value;
  const el = dir.y;
  const hl = Math.hypot(dir.x, dir.z) || 1e-4, h = [dir.x / hl, dir.z / hl];
  const col = v(SU.uBg).clone();
  const band = Math.exp(-Math.max(el + 0.01, 0) / 0.075) * sm(-0.16, -0.01, el);
  const hzv = v(SU.uHzDir), hzl = Math.hypot(hzv.x, hzv.z) || 1e-4;
  col.addScaledVector(v(SU.uHzColor), band * (0.3 + 0.7 * Math.max(0.5 + 0.5 * (h[0] * hzv.x / hzl + h[1] * hzv.z / hzl), 0) ** 2));
  const sd = v(SU.uSunDir);
  const cosA = dir.dot(sd), ang = Math.acos(Math.min(1, Math.max(-1, cosA)));
  const above = sm(-0.05, 0.02, el);
  const wide = Math.max(0.5 + 0.5 * cosA, 0) ** 4, mid = Math.exp(-ang * ang / 0.28), near = Math.exp(-ang * ang / 0.05);
  col.addScaledVector(v(SU.uSunVeil), (0.4 * wide + 0.5 * mid + 0.35 * near) * (0.8 + 0.2 * Math.exp(-Math.max(el, 0) / 0.2)) * above);
  const sl = Math.hypot(sd.x, sd.z) || 1e-4;
  const side = 0.5 + 0.5 * (h[0] * sd.x / sl + h[1] * sd.z / sl), warm = Math.max(side, 0) ** 1.25;
  const e = Math.min(1, Math.max(0, Math.max(el, 0) / 0.3));
  const grad = v(SU.uSkyLow).clone().lerp(v(SU.uSkyMid), sm(0, 0.4, e)).lerp(v(SU.uSkyHigh), sm(0.35, 1, e));
  const far = v(SU.uSkyHigh).clone().multiplyScalar(0.8).addScaledVector(v(SU.uSkyMid), 0.25);
  grad.copy(far.lerp(grad, warm)).multiplyScalar(0.4 + 0.6 * warm);
  col.addScaledVector(grad, v(SU.uDusk) * above);
  const core = Math.exp(-ang * ang / (0.045 * 0.045)), halo = Math.exp(-ang / 0.07), halo2 = Math.exp(-ang / 0.3);
  col.addScaledVector(v(SU.uSunCore), (0.9 * core + 0.75 * halo + 0.22 * halo2) * sm(-0.04, 0.005, el));
  return [comp(col.x), comp(col.y), comp(col.z)];
}
// directions : vers l'arbre depuis la caméra de départ (regard −110°), à droite, vers le soleil couchant, zénith,
// côté lever, horizon opposé
const dirs = [[-110, 4], [-70, 12], [-132, 2], [0, 89], [30, 3], [60, 20]].map(([az, el]) => {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  return new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
});

function sample(day) {
  const s = sky.update(day, 0);
  const w = s.weights || skyPhase(day).weights;
  const L = U.uLightDir.value;
  return {
    w: [w.dawn, w.day, w.dusk, w.night],
    sky: dirs.flatMap(skyColor),
    light: [U.uKey.value, U.uAmbient.value, U.uRim.value, s.daylight, s.night, s.skyLight, ...s.tint.toArray(), ...s.bg.toArray(),
      ...s.glow.toArray(), ...s.rays.toArray(), ...s.glare.toArray(), ...s.backlight.toArray(), s.petalGlow, ...s.veil.toArray(),
      sky.uniforms.uMoonVis.value, sky.uniforms.uNight.value, sky.uniforms.uCloudAmt.value],
    dir: L.clone(), sun: s.sunDir.clone(), moon: sky.uniforms.uMoonPos.value.clone().normalize(), glowDir: s.glowDir.clone(),
  };
}

// pas fin sur tout le cycle, en commençant juste avant 1 pour traverser 1 → 0 au milieu de l'échantillon
const STEP = 1e-4;
const N = Math.round(1 / STEP);
const days = [];
for (let i = 0; i <= N; i++) days.push(((0.5 + i * STEP) % 1 + 1) % 1); // de 0,5 à 0,5 (le 1 → 0 au milieu)
days.splice(N / 2, 0, 1 - 1e-9, 0); // 1 → 0 exactement

// Saut = discontinuité : quand un pas dépasse la pente admise, on le redécoupe (×10, trois fois, jusqu'à 1e-7) ;
// une variation continue se répartit sur les sous-pas, un saut reste entier dans l'un d'eux. La pente admise
// (par unité de jour) borne aussi les bascules trop brusques : 100 = 0,007 par image à ×1, 0,22 à ×32.
const LIM = { w: 100, sky: 100, light: 100, dir: 100 };
const fails = [];
const maxRate = { w: 0, sky: 0, light: 0, dir: 0 };
const delta = (a, b) => {
  const out = [];
  for (const key of ['w', 'sky', 'light']) for (let j = 0; j < a[key].length; j++) out.push([`${key}[${j}]`, key, Math.abs(b[key][j] - a[key][j])]);
  for (const key of ['dir', 'sun', 'moon', 'glowDir']) out.push([`direction ${key}`, 'dir', b[key].angleTo(a[key])]);
  return out;
};
// part de la variation d'une grandeur concentrée dans un seul sous-pas, à la plus fine découpe
function concentrated(d0, d1, idx, depth = 0) {
  const n = 10, dd = (((d1 - d0) % 1) + 1) % 1;
  let pS = sample(d0), tot = 0, best = 0, bestK = 0;
  for (let k = 1; k <= n; k++) {
    const dk = (d0 + dd * k / n) % 1, cS = sample(dk);
    const v = delta(pS, cS)[idx][2];
    tot += v;
    if (v > best) { best = v; bestK = k; }
    pS = cS;
  }
  const share = tot > 0 ? best / tot : 0;
  if (depth >= 2 || share < 0.5) return share;
  return concentrated((d0 + dd * (bestK - 1) / n) % 1, (d0 + dd * bestK / n) % 1, idx, depth + 1);
}
let prev = sample(days[0]), prevDay = days[0];
for (let k = 1; k < days.length; k++) {
  const d = days[k];
  const cur = sample(d);
  const dd = Math.max(1e-9, ((d - prevDay) % 1 + 1) % 1);
  const ds = delta(prev, cur);
  for (let i = 0; i < ds.length; i++) {
    const [name, kind, v] = ds[i];
    if (!Number.isFinite(v)) { fails.push(`${name} non fini au jour ${d}`); continue; }
    const r = v / dd;
    maxRate[kind] = Math.max(maxRate[kind], r);
    if (v > 1e-3 && concentrated(prevDay, d, i) > 0.9) fails.push(`${name} saute au jour ${prevDay.toFixed(5)} → ${d.toFixed(5)} (Δ ${v.toFixed(4)})`);
    else if (r > LIM[kind]) fails.push(`${name} bascule trop vite au jour ${d.toFixed(5)} : ${r.toFixed(0)} par unité de jour`);
  }
  prev = cur; prevDay = d;
}

// le matin, de minuit (soleil au plus bas) à midi (au plus haut) : la nuit ne fait que décroître, le jour que croître,
// l'aube monte puis redescend une seule fois, la lumière et le fond ne font que s'éclaircir, la phase dominante va
// nuit → aube → jour sans retour
let dMid = 0, dNoon = 0, lo = 1, hi = -1;
for (let i = 0; i < 20000; i++) {
  const d = i / 20000, e = sunPosition(d).el;
  if (e < lo) { lo = e; dMid = d; }
  if (e > hi) { hi = e; dNoon = d; }
}
const lum = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;
const order = ['night', 'dawn', 'day'];
let pn = 2, pd = -1, pk = -1, pbg = -1, pLight = -1, dawnPeak = false, pDawn = 0, rank = 0, pDl = -1;
const seq = [];
const span = ((dNoon - dMid) % 1 + 1) % 1;
for (let i = 0; i <= 20000; i++) {
  const d = (dMid + span * i / 20000) % 1;
  const s = sky.update(d, 0);
  const w = s.weights || skyPhase(d).weights;
  const eps = 1e-9;
  if (w.night > pn + eps) fails.push(`matin : la nuit remonte au jour ${d.toFixed(5)}`);
  if (w.day < pd - eps) fails.push(`matin : le jour redescend au jour ${d.toFixed(5)}`);
  if (w.dusk > 0) fails.push(`matin : poids du couchant non nul au jour ${d.toFixed(5)}`);
  if (s.daylight < pDl - eps) fails.push(`matin : la lumière du jour baisse au jour ${d.toFixed(5)}`);
  if (U.uKey.value < pk - eps) fails.push(`matin : la lumière de la scène baisse au jour ${d.toFixed(5)}`);
  if (lum(s.bg) < pbg - 1e-7) fails.push(`matin : le fond s'assombrit au jour ${d.toFixed(5)}`);
  if (dawnPeak && w.dawn > pDawn + eps) fails.push(`matin : l'aube remonte une seconde fois au jour ${d.toFixed(5)}`);
  if (w.dawn < pDawn - eps && w.dawn < 0.999) dawnPeak = true;
  const dom = ['night', 'dawn', 'day'].reduce((a, b) => (w[b] > w[a] ? b : a));
  const r = order.indexOf(dom);
  if (r < rank) fails.push(`matin : retour de « ${order[rank]} » à « ${dom} » au jour ${d.toFixed(5)}`);
  if (r !== rank || !seq.length) seq.push(dom);
  rank = Math.max(rank, r);
  pn = w.night; pd = w.day; pk = U.uKey.value; pbg = lum(s.bg); pDawn = w.dawn; pDl = s.daylight;
  pLight = pk;
}
if (seq.join(' → ') !== 'night → dawn → day') fails.push(`matin : suite des phases ${seq.join(' → ')}`);

console.log(`cycle échantillonné : ${days.length} pas de ${STEP} (1 → 0 compris), 6 directions de ciel`);
console.log(`aucun saut recherché par redécoupe ; pente max par unité de jour : poids ${maxRate.w.toFixed(1)}, ciel ${maxRate.sky.toFixed(1)}, lumière ${maxRate.light.toFixed(1)}, direction ${maxRate.dir.toFixed(1)} rad (toutes ≤ 100)`);
console.log(`matin : minuit au jour ${dMid.toFixed(4)}, midi au jour ${dNoon.toFixed(4)} ; phases dominantes : ${seq.join(' → ')}`);
for (const f of [...new Set(fails)].slice(0, 20)) console.error('ÉCHEC ' + f);
console.log(fails.length ? 'ÉCHEC : cycle discontinu ou matin qui revient en arrière' : 'OK : cycle continu, matin nuit → aube → jour sans retour');
process.exit(fails.length ? 1 : 0);
