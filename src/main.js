// Amorçage : réglages, rendu ASCII, scène, entrées, boucle.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadConfig } from './config/loadConfig.js';
import { AsciiRenderer, hexToVec3 } from './ascii/AsciiRenderer.js';
import { SHAPE_CHARS } from './ascii/glyphAtlas.js';
import { createSharedUniforms } from './scene/wind.js';
import { createGround } from './scene/ground.js';
import { TreeController } from './scene/tree/TreeController.js';
import { readSeed, writeSeed, randomSeed } from './scene/seed.js';
import { createHud } from './hud.js';
import { treeExtents, fitDistance } from './scene/framing.js';
import { Cycles } from './scene/cycles.js';
import { PointerWind } from './scene/pointer.js';
import { Petals } from './scene/petals.js';
import { createSky } from './scene/sky.js';
import { createLandscape } from './scene/landscape.js';
import { createGrass } from './scene/grass.js';

window.__SAKURA_BOOTED = true;
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const { cfg, messages } = loadConfig();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEG = Math.PI / 180;
const START_POLAR = 78; // vue de départ : un peu plus rasante, pour garder du ciel (et la lune) au-dessus de l'horizon

// ---- rendu --------------------------------------------------------------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.autoClear = false;

const C = cfg.COLORS;
// Luminosité du décor : relève l'exposition (glyphes plus denses) et le plancher de couleur
// du bois, du sol et du paysage. Le gain de couleur est borné : le rose reste le plus lumineux.
const DB = cfg.DECOR_BRIGHTNESS;
const decorDim = (base) => Math.min(0.92, Math.max(0.3, base + 0.22 * (DB - 1)));
const decorGain = (base) => Math.min(1.08, base * (0.85 + 0.15 * DB));
const ascii = new AsciiRenderer(renderer, {
  fontSize: cfg.FONT_SIZE,
  fontFamily: cfg.FONT_FAMILY,
  fontWeight: cfg.FONT_WEIGHT === 'normal' ? 'normal' : 'bold',
  lineHeight: cfg.LINE_HEIGHT,
  cellWidth: cfg.CELL_WIDTH,
  shapes: cfg.SHAPES,
  // fond doux : luminosité de la couleur de chaque famille laissée sous les formes (0 = aucun fond : lumières du
  // ciel, reliefs qui ont leur propre fond, brume, nuages) ; la force globale suit le jour et la nuit (applyCycles).
  // Les fleurs, très claires, restent sous leurs ronds : le rose de leur fond est bas.
  paintAmount: [0.45, 0.9, 0.9, 0, 0, 0.6, 0.8, 0, 0, 0, 0, 0],
  paintStrength: cfg.PAINT.strength,
  body: cfg.PAINT.body,
  paintSoftness: cfg.PAINT.softness,
  warmColor: C.sunCore,
  // catégories : 0 fleurs/pétales, 1 bois, 2 herbe proche, 3 lumières (lune, étoiles),
  //              4 roche (collines, montagnes), 5 tapis de pétales au sol, 6 plaine lointaine, 7 brume
  //              8 nuages (9–11 en réserve)
  ramps: [cfg.RAMP_BLOSSOM, cfg.RAMP_WOOD, cfg.RAMP_GRASS, cfg.RAMP, cfg.RAMP_ROCK,
    [[' '], cfg.PETAL_GROUND_GLYPHS.slice(0, 2), cfg.PETAL_GROUND_GLYPHS.slice(2, 4)], cfg.RAMP_PLAIN, cfg.RAMP_HAZE,
    cfg.RAMP_CLOUD, [[' '], ['.']], [[' '], ['.']], [[' '], ['.']]],
  // traits orientés par famille, et couverture de la case sous laquelle ils remplacent la rampe
  // (bois : rameaux fins et bords du tronc ; herbe et roche : partout où la scène en demande)
  familyGlyphs: [null, cfg.WOOD_GLYPHS, cfg.GRASS_GLYPHS, null, cfg.RIDGE_GLYPHS, null, null, null],
  lineCov: [0, 0.72, 1.01, 0, 1.01, 0, 0, 0],
  // seuil du trait par famille : un brin d'herbe (fin) devient un trait dès qu'il occupe une petite part de sa case
  lineMinK: [1, 1, 0.45, 1, 1, 1, 1, 1],
  contourGlyphs: cfg.CROWN_CONTOUR,
  // bords de l'écorce (1) et des reliefs (4) : caractère choisi d'après la forme du bord parmi ces candidats
  // (leur rampe, leurs traits, et quelques glyphes de bord : haut, bas, gauche, droite)
  shapeCandidates: [null, [...new Set([...cfg.RAMP_WOOD.flat(), ...cfg.WOOD_GLYPHS, '.', "'", '`', ',', '_', '(', ')'])].filter((c) => c !== ' ').slice(0, 16),
    null, null, [...new Set([...cfg.RAMP_ROCK.flat(), ...cfg.RIDGE_GLYPHS, '.', ',', '_'])].filter((c) => c !== ' ').slice(0, 16)],
  orientedGlyphs: cfg.PETAL_GLYPHS,
  groundGlyphs: cfg.PETAL_GROUND_GLYPHS,
  supersample: cfg.SUPERSAMPLE,
  hysteresis: cfg.HYSTERESIS,
  glow: cfg.GLOW,
  aerial: cfg.AERIAL,
  palette: {
    background: C.background,
    haze: C.haze,
    // [ombre ou ton A, ton B, lumière]
    categories: [[C.blossom, C.blossomDeep, C.blossomLight], [C.wood, C.woodBark, C.woodLight], [C.grass, C.grassTip],
      [C.star, C.moon], [C.rock, C.rockFar], [C.blossom, C.blossomDeep], [C.plain, C.grassTip], [C.haze, C.rockFar],
      [C.cloud, C.sunsetCloud, C.sunsetCloud], [C.star, C.star], [C.star, C.star], [C.star, C.star]],
  },
  priority: [1.5, 1, 0.75, 1.3, 0.5, 0.95, 0.7, 0.55, 0.9],
  // le rose est protégé de la teinte du jour/nuit ; le décor la prend franchement
  tintAmount: [0.15, 0.85, 0.85, 0, 1, 0.15, 0.9, 1, 0.5],
  gain: [1, decorGain(0.95), decorGain(1.0), 1, decorGain(0.9), 0.86, decorGain(0.9), decorGain(0.9), decorGain(0.8)],
  dim: [0.5, decorDim(0.5), decorDim(0.5), 0.55, decorDim(0.6), 0.72, decorDim(0.55), decorDim(0.6), decorDim(0.6)],
  lightAmount: [0.35, 0.3, 0, 0, 0, 0.3, 0, 0, 0.3],
  catExposure: [1, 1.3 * DB, 1.1 * DB, 1, 1, 1, 1, 1, 1],
  glowWeight: [1, 0.22, 0.12, 1, 0, 0.45, 0, 0, 0.3],
  // tapis de pétales : deux paliers proches, marge doublée ; herbe × 1,4 (session 6 : brins et semis tiennent leur
  // palier ; essayé sur la plaine et la brume : la plaine collait à l'écran, glissement 0,22 au couchant)
  hystK: [1, 1, 1.4, 1, 1, 2, 1, 1, 1.5],
  orientedCategory: 0,
  occluders: [1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0], // un pétale passe devant l'herbe, le tapis, le paysage et les nuages, pas devant le bois ni les fleurs
  gamma: 1,
});
const hazeBase = hexToVec3(C.haze);
const hazeNow = new THREE.Vector3();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(cfg.CAMERA.fov, 1, 0.1, 260);
const TARGET = new THREE.Vector3(0, 2.5, 0);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(TARGET);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.6;
controls.zoomSpeed = 0.7;
controls.minDistance = cfg.CAMERA.minDistance;
controls.maxDistance = cfg.CAMERA.maxDistance;
controls.minPolarAngle = cfg.CAMERA.minPolarDeg * DEG;
controls.maxPolarAngle = cfg.CAMERA.maxPolarDeg * DEG;

function setCamera(azDeg, polarDeg, dist) {
  const s = new THREE.Spherical(dist, polarDeg * DEG, azDeg * DEG);
  camera.position.setFromSpherical(s).add(controls.target);
  camera.lookAt(controls.target);
  controls.update();
}
setCamera(20, START_POLAR, cfg.CAMERA.distance);

// ---- scène ------------------------------------------------------------------------
const U = createSharedUniforms(cfg);
const ground = createGround(U, { decor: DB });
scene.add(ground.mesh);
const grass = createGrass(U, ground.uniforms);
scene.add(grass.mesh);
const sky = createSky(U, cfg);
scene.add(sky.group);
ascii.setSky(sky.skyGlsl, sky.skyUniforms);
// fond des reliefs : leur matière derrière leurs glyphes (passe arrière-plan, calque 2) ; sans lui, le ciel
const BACKDROP_LAYER = 2;
const landscape = createLandscape(U, { strength: cfg.LANDSCAPE, decor: DB,
  backdrop: { layer: BACKDROP_LAYER, rock: C.rock, rockFar: C.rockFar, tone: 0.3 } });
scene.add(landscape.group);
ascii.setBackdrop(BACKDROP_LAYER, cfg.SKY.mountainBackdrop);

const hud = createHud({ helpSeconds: cfg.HELP_SECONDS, reducedMotion });
messages.forEach((m) => { hud.notify(m, 20); console.warn(`[sakura] ${m}`); });

// cadrage : la caméra vise le milieu de chaque nouvel arbre et recule/avance pour le montrer
// en entier avec une marge garantie (transition douce ; instantanée au redimensionnement)
// l'arbre occupe environ la moitié de la largeur : sol, paysage et ciel tout autour
const FRAME_MARGIN = 0.12;   // en hauteur
const FRAME_MARGIN_X = 0.5;  // en largeur
const targetGoal = TARGET.clone();
let distanceGoal = 0;
let extents = null;
function fitFor(polar) {
  return fitDistance(camera, extents, targetGoal.y, polar, FRAME_MARGIN, FRAME_MARGIN_X);
}
function frameTree(instant) {
  if (!extents) return;
  targetGoal.set(extents.cx, extents.H * 0.46, extents.cz);
  const fit = fitFor(controls.getPolarAngle());
  controls.maxDistance = Math.max(cfg.CAMERA.maxDistance, fit * 1.4);
  controls.minDistance = Math.min(cfg.CAMERA.minDistance, fit);
  if (instant) {
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.copy(targetGoal);
    camera.position.copy(targetGoal).addScaledVector(dir, fit);
    distanceGoal = 0;
    controls.update();
  } else {
    distanceGoal = fit;
  }
}
const tree = new TreeController(scene, U, cfg, {
  onBuilt: (t) => {
    ground.setShadow(t.data.lobes, U.uLightDir.value);
    extents = treeExtents(t.data);
    frameTree(false);
    petals?.setSource(t.data, t.blossoms.userData.list);
  },
});
if (reducedMotion) tree.growSeconds = Math.min(cfg.GROW_SECONDS, 1.2);

let currentSeed = readSeed() || randomSeed();
function plant(seed) {
  currentSeed = seed;
  writeSeed(seed);
  hud.setSeed(seed);
  landscape.build(seed);
  tree.plant(seed);
}
plant(currentSeed);
window.addEventListener('hashchange', () => {
  const s = readSeed();
  if (s && s !== currentSeed) plant(s);
});
hud.regrowButton.addEventListener('click', () => { if (!afk.manual) plant(randomSeed()); });
// graine saisie au double-clic : Entrée la plante (bloquée en mode AFK manuel)
hud.setSeedEditor({ canEdit: () => !afk.manual, onSubmit: (s) => plant(s) });
// le clic sur la scène qui ferme la saisie ne secoue pas l'arbre (il sert seulement à annuler)
let swallowClick = false;
window.addEventListener('pointerdown', (e) => { swallowClick = hud.editingSeed && !(e.target instanceof HTMLInputElement); }, { capture: true });

// ---- taille -----------------------------------------------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  const { aspect } = ascii.setSize(w, h, dpr);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  U.uPixelWorld.value = (2 * Math.tan((camera.fov * DEG) / 2)) / ascii.sceneHeight;
  U.uCellWorld.value = (2 * Math.tan((camera.fov * DEG) / 2)) / ascii.rows;
  U.uViewport.value.set(ascii.cols * ascii.o.supersample, ascii.rows * ascii.o.supersample);
  frameTree(true);
}
window.addEventListener('resize', resize);
resize();

// ---- cycles et souris ------------------------------------------------------------------
const cycles = new Cycles(cfg);
const petals = new Petals(scene, U, cfg.MAX_PETALS);
if (tree.data && tree.blossoms) petals.setSource(tree.data, tree.blossoms.userData.list);

// secousse : une poussée qui revient au repos sans osciller (aucun rebond), plus un frisson
// des rameaux fins qui s'éteint en une seconde environ
const shake = { t: 99, dir: new THREE.Vector3(1, 0, 0), amp: 0 };
function shakeTree(strength = 1) {
  if (reducedMotion) return;
  const a = Math.random() * Math.PI * 2;
  shake.dir.set(Math.cos(a), 0, Math.sin(a));
  shake.t = 0;
  shake.amp = 0.07 * strength;
}

// clic : près d'un rameau peu fleuri → éclosion ; ailleurs → secousse + pluie de pétales
const ndcV = new THREE.Vector3();
function pickTwig(clientX, clientY) {
  if (!tree.data) return -1;
  const r = canvas.getBoundingClientRect();
  const maxD = 22; // px CSS : la tolérance ne dépend pas de la finesse de la grille
  let best = -1, bestD = maxD;
  const nodes = tree.data.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.r > 0.04 || n.kind < 2) continue;
    ndcV.set(n.p[0], n.p[1], n.p[2]).project(camera);
    if (ndcV.z > 1) continue;
    const x = r.left + (ndcV.x * 0.5 + 0.5) * r.width, y = r.top + (-ndcV.y * 0.5 + 0.5) * r.height;
    const d = Math.hypot(x - clientX, y - clientY);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
function bloomDensityNear(id, radius = 0.3) {
  const p = tree.data.nodes[id].p, thin = U.uThin.value * 1.1;
  let c = 0;
  for (const b of tree.blossoms.userData.list) {
    if (((b.seed * 7.31) % 1) <= thin) continue;
    const a = tree.data.nodes[b.anchor].p;
    if ((a[0] - p[0]) ** 2 + (a[1] - p[1]) ** 2 + (a[2] - p[2]) ** 2 < radius * radius) c++;
  }
  return c;
}
function onCanvasClick(x, y) {
  if (!tree.blossoms || !(tree.state === 'grown' || tree.state === 'growing')) return;
  const id = pickTwig(x, y);
  if (id >= 0 && bloomDensityNear(id) < 5) {
    const p = tree.data.nodes[id].p;
    const near = [];
    tree.data.nodes.forEach((n, i) => {
      if (n.r < 0.035 && n.kind >= 2 && (n.p[0] - p[0]) ** 2 + (n.p[1] - p[1]) ** 2 + (n.p[2] - p[2]) ** 2 < 0.4) near.push(i);
    });
    tree.blossoms.userData.bloomAt(near.length ? near : [id], U.uTime.value);
    lastClick = 'bloom';
  } else {
    shakeTree(1);
    petals.emit(reducedMotion ? 80 : 260, U.uThin.value);
    lastClick = 'shake';
  }
}
let lastClick = '';
let petalsEnabled = true;
const pointer = new PointerWind(canvas, camera, controls.target, U, {
  strength: cfg.MOUSE_WIND * (reducedMotion ? 0.4 : 1),
  onClick: (x, y) => { if (swallowClick) { swallowClick = false; return; } onCanvasClick(x, y); },
  // une rafale détache quelques pétales des grappes qu'elle traverse
  onGust: (p, amp) => {
    if (!tree.grown || !petalsEnabled) return;
    const rate = cycles.bloomState().petalRate;
    const n = Math.floor(amp * 2.2 * Math.min(2, rate) + Math.random());
    if (n > 0) petals.emitNear(p, 0.8, n, U.uThin.value);
  },
});
if (reducedMotion) U.uBreeze.value = cfg.BREEZE * 0.4;

let lastShadowDir = new THREE.Vector3();
function applyCycles() {
  const b = cycles.bloomState();
  U.uThin.value = b.thin;
  U.uBudness.value = b.budness;
  // les nuages dérivent avec le temps de la scène (figés si le mouvement est réduit)
  const s = sky.update(cycles.day, reducedMotion ? 0 : U.uTime.value);
  ascii.setBackground(s.bg);
  ascii.setTint(s.tint);
  ascii.setTintShadow(s.tintShadow);
  ascii.setHorizon(s.glow, s.glowDir);
  // voile de brume : bande basse centrée sur le pied des reliefs (≈ −3°), en lumière, sans glyphes
  ascii.setVeil(s.veil, -0.055, 0.035, s.veilSky);
  ascii.setRays(s.sunDir, s.rays);
  ascii.setSunLight(s.glare, s.backlight, s.petalSpark, s.petalGlow);
  ascii.setGlow(cfg.GLOW * (1 + 0.5 * s.night));
  // fond doux : plus faible la nuit (elle reste sombre)
  // (au couchant, la lumière des traits des montagnes compte dans le plancher de luminosité de tout le fond doux)
  ascii.setPaint(cfg.PAINT.strength * (1 + (cfg.PAINT.night - 1) * s.night), Math.min(1, s.dusk * 1.5));
  landscape.setSkyLight(s.skyLight);
  landscape.setDaylight(s.daylight);
  // brume : suit la lumière du ciel (plus sombre la nuit) et la teinte de l'éclairage
  ascii.setHaze(hazeNow.copy(hazeBase).multiply(s.tint).multiplyScalar(0.5 + 0.5 * s.skyLight));
  landscape.setBackdropLight(s.tint, hazeNow);
  ground.setSkyLight(s.skyLight);
  // tapis de pétales sous la couronne : présent en floraison, épais pendant la chute, fond au repos
  const p = cycles.bloom;
  ground.setCarpet(p < 0.2 ? 0.05 * (1 - p / 0.2) : p < 0.6 ? 0.55 * smooth01(0.2, 0.45, p)
    : p < 0.85 ? 0.55 + 0.45 * smooth01(0.6, 0.8, p) : 1 - smooth01(0.85, 0.99, p));
  // ombre de la couronne au sol : suit la lumière (mise à jour quand elle a tourné)
  if (tree.data && lastShadowDir.distanceToSquared(U.uLightDir.value) > 1e-4) {
    lastShadowDir.copy(U.uLightDir.value);
    ground.setShadow(tree.data.lobes, U.uLightDir.value);
  }
}

// ---- mode AFK : la caméra tourne lentement autour de l'arbre -----------------------------
// Automatique : après AFK_SECONDS sans souris ni clavier ; la moindre action rend la main.
// Manuel (bouton, Échap pour sortir) : même rotation, et toute interaction avec la scène est bloquée.
// La vitesse suit sa consigne en douceur (démarrage ~3 s, arrêt ~1 s) : la caméra ne saute jamais,
// car on fait tourner sa position actuelle autour de la cible, que les contrôles reprennent telle quelle.
const afk = {
  allowed: true,            // désactivable par les tests (__sakura.afk = false)
  auto: cfg.AFK_SECONDS > 0 && !reducedMotion,
  idle: 0,
  manual: false,
  speed: 0,                 // degrés par seconde, courant
  fixedDt: 0,               // tests : pas de rotation fixe par image (1/60 = mesure comme à 60 i/s, quelle que soit la machine)
};
const afkButton = document.getElementById('afk');
function setManualAfk(on) {
  afk.manual = !!on && afk.allowed;
  afk.idle = 0;
  controls.enabled = !afk.manual;          // glisser et molette
  pointer.locked = afk.manual;             // vent souris et clics
  hud.regrowButton.disabled = afk.manual;  // nouvel arbre
  if (afk.manual) hud.cancelSeedEdit();    // saisie de graine
  document.getElementById('seed').classList.toggle('locked', afk.manual);
  canvas.classList.toggle('locked', afk.manual);
  afkButton.setAttribute('aria-pressed', String(afk.manual));
  afkButton.textContent = afk.manual ? '[ ● AFK actif · Échap ]' : '[ ◌ mode AFK ]';
  afkButton.title = afk.manual ? 'Quitter le mode AFK (Échap)' : 'Mode AFK : la caméra tourne seule, la scène ne répond plus (Échap pour sortir)';
}
afkButton.addEventListener('click', (e) => {
  setManualAfk(!afk.manual);
  // activé à la souris : on rend le focus à la page, sinon Espace (bloqué en mode AFK) actionnerait le bouton
  if (e.detail > 0) afkButton.blur();
});
setManualAfk(false);
const wakeUp = () => { afk.idle = 0; };
for (const ev of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart']) window.addEventListener(ev, wakeUp, { passive: true });
// on saisit la caméra : la rotation s'arrête net (pas de lutte entre la main et l'orbite)
controls.addEventListener('start', () => { if (!afk.manual) afk.speed = 0; });
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const orbitTmp = new THREE.Vector3();
function updateAfk(dt) {
  afk.idle += dt;
  const autoOn = afk.allowed && afk.auto && afk.idle >= cfg.AFK_SECONDS;
  const goal = afk.manual || autoOn ? cfg.AFK_ORBIT_SPEED * (reducedMotion ? 0.5 : 1) : 0;
  const tau = goal > afk.speed ? 1.1 : 0.25; // démarrage (~3 s) plus doux que l'arrêt (~1 s)
  afk.speed += (goal - afk.speed) * (1 - Math.exp(-dt / tau));
  if (afk.speed < 0.05 && goal === 0) { afk.speed = 0; return; } // 0,05 °/s : imperceptible
  orbitTmp.copy(camera.position).sub(controls.target).applyAxisAngle(Y_AXIS, afk.speed * DEG * (afk.fixedDt || dt));
  camera.position.copy(controls.target).add(orbitTmp);
}

// ---- clavier ------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // saisie en cours (graine) : aucune lettre tapée ne doit déclencher de raccourci
  if (hud.editingSeed || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target?.isContentEditable) return;
  // espace / entrée sur un bouton : on laisse le bouton agir
  if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (afk.manual) { setManualAfk(false); e.preventDefault(); } return; }
  // mode AFK manuel : seuls l'aide (H) et le compteur (F) restent disponibles
  if (afk.manual && !(k === 'f' || k === 'h' || k === '?')) return;
  if (k === 'r') plant(randomSeed());
  else if (k === 'f') hud.toggleFps();
  else if (k === 'h' || k === '?') hud.toggleHelp();
  else if (k === ' ') hud.notify(cycles.togglePause() ? 'cycles en pause' : 'cycles en marche', 2);
  else if (k === '+' || k === '=' || e.code === 'NumpadAdd') hud.notify(`cycles ×${cycles.faster()}`, 2);
  else if (k === '-' || e.code === 'NumpadSubtract') hud.notify(`cycles ×${cycles.slower()}`, 2);
  else if (k === 'b') hud.notify(`floraison : ${cycles.nextBloom()}`, 2.5);
  else if (k === 'n') hud.notify(`${cycles.nextDay()}`, 2.5);
  else return;
  e.preventDefault();
});

// ---- qualité automatique : si l'image ralentit durablement, on réduit le sur-échantillonnage ----
let slowFor = 0;
let autoQualityOn = true;
function autoQuality(frameMsNow, dt) {
  if (!autoQualityOn || frameMsNow > 200 || !tree.grown) return; // onglet en arrière-plan, génération : on ignore
  if (frameMsNow > (1000 / cfg.FPS) * 1.3) slowFor += dt; else slowFor = Math.max(0, slowFor - dt * 0.5);
  if (slowFor > 3 && ascii.o.supersample > 2) {
    slowFor = 0;
    ascii.setSupersample(ascii.o.supersample - 1);
    sky.setSupersample(ascii.o.supersample);
    resize();
    hud.notify(`image allégée automatiquement (sur-échantillonnage ${ascii.o.supersample})`, 6);
    console.info(`[sakura] sur-échantillonnage réduit à ${ascii.o.supersample}`);
  }
}

// ---- boucle -----------------------------------------------------------------------
let frozen = false;
let lastFrame = 0;
const frameWaiters = [];
const frameMs = 1000 / cfg.FPS;
const stats = { frameMs: 0, cpuMs: 0, frames: 0 };

function frame(now) {
  requestAnimationFrame(frame);
  if (lastFrame && now - lastFrame < frameMs - 1.5) return;
  const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / cfg.FPS;
  stats.frameMs = now - lastFrame;
  stats.frames++;
  lastFrame = now;
  const t0 = performance.now();

  if (!frozen) {
    U.uTime.value += dt;
    tree.update(dt);
    cycles.update(dt);
    pointer.update(dt);
    applyCycles();
    // secousse : bosse unique (t/τ)·e^(1−t/τ), maximale à 0,18 s, sans dépassement ; frisson qui s'éteint
    shake.t += dt;
    const ts = shake.t / 0.18;
    U.uShake.value.copy(shake.dir).multiplyScalar(shake.amp * ts * Math.exp(1 - ts));
    U.uShiver.value = shake.amp > 0 ? 1.6 * (1 - Math.exp(-shake.t / 0.04)) * Math.exp(-shake.t / 0.45) : 0;
    // pétales : émission continue (phase de floraison, renforcée par le vent souris)
    if (tree.grown && petalsEnabled) {
      const gust = U.uMouseVel.value.length();
      const rate = cfg.PETAL_RATE * cycles.bloomState().petalRate * (1 + 0.6 * gust) * (reducedMotion ? 0.4 : 1);
      petals.emitRate(rate, dt, U.uThin.value);
    }
    petals.update(dt);
  }
  applyCycles();
  updateAfk(dt);
  if (controls.target.distanceToSquared(targetGoal) > 1e-6) {
    const k = 1 - Math.exp(-dt * 2.5);
    const d = targetGoal.clone().sub(controls.target).multiplyScalar(k);
    controls.target.add(d);
    camera.position.add(d);
  }
  if (distanceGoal) {
    const off = camera.position.clone().sub(controls.target);
    const d = off.length();
    if (Math.abs(d - distanceGoal) < 0.01) distanceGoal = 0;
    else camera.position.copy(controls.target).addScaledVector(off, (d + (distanceGoal - d) * (1 - Math.exp(-dt * 2.5))) / d);
  }
  controls.update();
  // contre-jour : la caméra regarde-t-elle vers la lumière ? (plan horizontal)
  {
    const L = U.uLightDir.value;
    const cx = camera.position.x - controls.target.x, cz = camera.position.z - controls.target.z;
    const lh = Math.hypot(L.x, L.z) || 1, ch = Math.hypot(cx, cz) || 1;
    U.uBacklit.value = Math.max(0, -(cx * L.x + cz * L.z) / (lh * ch));
    ascii.setBacklit(U.uBacklit.value);
  }
  ascii.render(scene, camera);
  // tests : attentes « image suivante », résolues juste après le rendu (tampon de dessin encore intact)
  if (frameWaiters.length) { const w = frameWaiters.splice(0); w.forEach((f) => f()); }
  stats.cpuMs = performance.now() - t0;
  hud.frame(now);
  autoQuality(stats.frameMs, dt);
}
requestAnimationFrame(frame);

// ---- accès pour les tests scriptés ------------------------------------------------------
window.__sakura = {
  get stats() {
    return { fps: hud.lastFps, ...stats, cols: ascii.cols, rows: ascii.rows, ...tree.stats(),
      petals: petals.count, petalsAir: petals.airCount, petalsGround: petals.groundCount, petalMs: +petals.cpuMs.toFixed(2), lastClick };
  },
  petals,
  set petalsEnabled(v) { petalsEnabled = v; },
  set autoQuality(v) { autoQualityOn = v; },
  /** false : aucune rotation AFK (ni automatique, ni manuelle), pour les mesures à caméra fixe */
  set afk(v) { afk.allowed = !!v; if (!v) { setManualAfk(false); afk.speed = 0; } },
  get afkState() { return { allowed: afk.allowed, auto: afk.auto, manual: afk.manual, idle: +afk.idle.toFixed(2), speed: +afk.speed.toFixed(3) }; },
  setManualAfk,
  /** tests : pas de rotation AFK fixe par image, en secondes (0 = temps réel) */
  set afkFixedDt(v) { afk.fixedDt = v; },
  hud,
  /** délai d'inactivité avant la rotation automatique (tests) */
  set afkSeconds(v) { cfg.AFK_SECONDS = v; afk.auto = v > 0 && !reducedMotion; },
  get supersample() { return ascii.o.supersample; },
  /** état de la caméra (tests) : azimut en degrés, distance et bornes de zoom */
  get cameraState() {
    return { az: (controls.getAzimuthalAngle() * 180) / Math.PI, dist: camera.position.distanceTo(controls.target), min: controls.minDistance, max: controls.maxDistance };
  },
  /** case de la grille (col, ligne depuis le bas, comme readCells) d'un point 3D */
  cellOf(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { col: Math.floor((v.x * 0.5 + 0.5) * ascii.cols), row: Math.floor((v.y * 0.5 + 0.5) * ascii.rows) };
  },
  click: (x, y) => onCanvasClick(x, y),
  tree,
  scene,
  /** position écran (px CSS) d'un point 3D */
  screenOf(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
  },
  /** carte graphique utilisée (lu à la demande : certains navigateurs avertissent sur cette extension) */
  get gpu() {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  },
  setCamera,
  finishGrowth: () => { tree.finishGrowth(); frameTree(true); },
  /** vue cadrée automatiquement sous un azimut et un angle polaire donnés (degrés) */
  view(azDeg, polarDeg, zoom = 1) {
    if (!extents) return;
    controls.target.copy(targetGoal);
    setCamera(azDeg, polarDeg, fitFor(polarDeg * DEG) * zoom);
  },
  plant,
  freeze: (on = true) => { frozen = on; },
  cycles,
  pointer,
  U,
  readCells: () => ascii.readCells(),
  /** tests : promesse résolue juste après le rendu de l'image suivante (capture exacte, matrices de cette image) */
  nextFrame: () => new Promise((res) => frameWaiters.push(res)),
  /** tests : matrices de la caméra de la dernière image (tableaux colonne par colonne) */
  camMatrices: () => ({ P: camera.projectionMatrix.elements.slice(), W: camera.matrixWorld.elements.slice(), V: camera.matrixWorldInverse.elements.slice() }),
  /** tests : profondeur (m) de la famille affichée par case, -1 = ciel */
  readDepthCells: () => ascii.readDepthCells(),
  /** tests : intensité par case (après débruitage) et position d'encre des paliers de chaque famille */
  readIntensityCells: () => ascii.readIntensityCells(),
  rampLevels: () => ascii.rampLevels(),
  /** tests : encre réelle de chaque glyphe de l'atlas, et caractères dessinés (formes) */
  atlasInk: () => ({ chars: ascii.atlas.chars.slice(), ink: ascii.atlas.ink.slice(), shape: Object.keys(SHAPE_CHARS) }),
  /** tests : géométrie des ronds (pas de la trame en px, diamètres en part du pas, caractère → taille, rayon continu ?) */
  shapeInfo() {
    const c = ascii.cellCss;
    const dotChars = {};
    for (const [ch, s] of Object.entries(SHAPE_CHARS)) if (s.kind === 'dot') dotChars[ch] = s.size;
    return { sdf: !!cfg.SHAPES.sdfDots, dot: cfg.SHAPES.dot.slice(), dotRows: cfg.SHAPES.dotRows, pitch: Math.min(c.w, c.h / cfg.SHAPES.dotRows), dotChars };
  },
  /** tests : couverture brute des fleurs et de la famille affichée par case */
  readCoverCells: () => ascii.readCoverCells(),
  /** tests (session 7) : couverture brute des fleurs et du bois par case, et seuil du z-buffer de la couronne */
  readFrontCells: () => ascii.readFrontCells(),
  /** azimut de caméra (degrés) qui regarde vers le soleil, au moment courant du cycle */
  sunCameraAz: () => sky.sunCameraAz(cycles.day),
  /** position à l'écran (px CSS) de la direction du soleil (peut être hors cadre) */
  sunScreen() {
    const d = sky.update(cycles.day, U.uTime.value).sunDir;
    return this.screenOf(camera.position.x + d.x * 1000, camera.position.y + d.y * 1000, camera.position.z + d.z * 1000);
  },
  /** grille + couleur réelle de chaque glyphe (test « palette ») */
  readCellsColor: () => ascii.readCells(true),
  /**
   * Contrôle des pétales par la COULEUR : chaque case dessinée par un pétale (en vol ou posé)
   * doit être rose (rouge nettement au-dessus du vert, bleu entre les deux).
   */
  diagPetalCells() {
    const R = ascii.readCells(true);
    let petal = 0, wrong = 0;
    const bad = [];
    for (let k = 0; k < R.glyph.length; k++) {
      if (!R.glyph[k] || !R.oriented[k]) continue;
      petal++;
      const r = R.color[k * 4], g = R.color[k * 4 + 1], b = R.color[k * 4 + 2];
      if (!(r > g + 40 && b > g && r > b)) { wrong++; if (bad.length < 5) bad.push([r, g, b]); }
    }
    return { petal, wrong, bad };
  },
  get grown() { return tree.grown; },
  /** sonde de performance (tools/perf-probe.mjs) : coupe ou rétablit un élément */
  debug: {
    nuages: (on) => { sky.group.children[3].visible = on && cfg.SKY.clouds > 0 && cfg.SKY.cloudsAsText; },
    reliefs: (on) => { landscape.group.visible = on; },
    /** fond des montagnes : 1 = leur matière, 0 = traits posés sur le ciel (comparaison) */
    fond: (v) => ascii.setBackdrop(BACKDROP_LAYER, v),
    sol: (on) => { ground.mesh.visible = on; },
    ciel: (on) => { ascii.skipSky = !on; },
    /** diagnostic de la stabilisation : { denoise, hyst, hystK, famKeep, flowerKeep, varKeep, lineHystK, contourHyst } ; null = départ */
    stab: (v) => ascii.setStab(v),
    arbre: (on) => { for (const m of [tree.wood, tree.blossoms]) if (m) m.visible = on; },
    /** pétales (en vol et posés) visibles ou non (mesure des contours) */
    petales: (on) => { petals.mesh.visible = on; },
    /** géométrie de la grille en px de l'écran (mesure des contours) : colonnes, lignes, taille de case, décalage */
    grille: () => ({ cols: ascii.cols, rows: ascii.rows, cw: ascii.atlas.cellW, ch: ascii.atlas.cellH,
      ox: ascii.composite.uniforms.uOffsetPx.value[0], oy: ascii.composite.uniforms.uOffsetPx.value[1], w: canvas.width, h: canvas.height }),
    /** nombre d'images où la passe des rayons a tourné (0 = jamais : son programme n'a pas encore servi) */
    get raysRuns() { return ascii.raysRuns || 0; },
  },
};
