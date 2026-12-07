// Ciel et cycle jour/nuit : soleil puis lune comme lumière principale, lune en disque ASCII,
// étoiles fixes (scintillement lent et déterministe), lucioles la nuit, teinte de l'éclairage.
// Le fond reste toujours sombre : le jour se lit dans la lumière (teinte du bois, du sol et du paysage,
// lueur basse à l'horizon), pas dans le fond. Le rose est protégé : il ne prend qu'un soupçon de teinte.
import * as THREE from 'three';
import { asciiShaderMaterial, hexToVec3 } from '../ascii/AsciiRenderer.js';
import { LIGHT_GLSL, NOISE_GLSL } from './wind.js';

const STAR_COUNT = 650;
const FIREFLIES = 28;
const SKY_R = 150;          // au-delà des montagnes du fond (anneaux de 44 à 96 m)
const MOON_AZ = -1.92;     // azimut moyen de la lune (radians) : derrière l'arbre vu de la caméra de départ
const SUN_AZ = 0.75;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const STAR_VERT = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uSS;
in float aMag;
in float aPhase;
out float vI;
void main() {
  // scintillement lent (période de 8 à 20 s), sans aléatoire d'une image à l'autre
  float tw = 0.75 + 0.25 * sin(uTime * (0.3 + aPhase * 0.5) + aPhase * 40.0);
  vI = uNight * aMag * tw;
  gl_PointSize = uSS * (0.75 + 0.6 * aMag);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const STAR_FRAG = /* glsl */ `
in float vI;
void main() {
  if (vI < 0.02) discard;
  asciiOut(min(1.0, 0.35 + vI * 1.2), 0.0, vec4(0.0, 0.0, 0.0, 1.0), 1.0);
}`;

const FLY_VERT = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uSS;
in vec4 aSeed;
out float vI;
void main() {
  float t = uTime;
  vec3 p = position + vec3(sin(t * 0.21 + aSeed.x * 6.3) * 0.9, sin(t * 0.37 + aSeed.y * 6.3) * 0.35, cos(t * 0.17 + aSeed.z * 6.3) * 0.9);
  float blink = pow(max(0.0, sin(t * (0.45 + aSeed.w * 0.3) + aSeed.x * 20.0)), 6.0);
  vI = uNight * blink;
  gl_PointSize = uSS * 1.1;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FLY_FRAG = /* glsl */ `
in float vI;
void main() {
  if (vI < 0.03) discard;
  asciiOut(vI, 0.45, vec4(0.0, 0.0, 0.0, 1.0), 1.0);
}`;

const MOON_VERT = /* glsl */ `
uniform vec3 uMoonPos;
uniform float uMoonR;
out vec2 vUv;
void main() {
  vUv = position.xy;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = uMoonPos + (right * position.x + up * position.y) * uMoonR;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const MOON_FRAG = /* glsl */ `
${NOISE_GLSL}
uniform float uMoonVis;
in vec2 vUv;
void main() {
  float d = length(vUv);
  if (d > 1.0 || uMoonVis < 0.01) discard;
  // mers lunaires et cratères : bruit fixe, assombrissement du limbe
  float maria = smoothstep(0.5, 0.75, vnoise(vUv * 2.3 + 4.1) * 0.7 + vnoise(vUv * 5.0) * 0.3);
  float limb = sqrt(max(0.0, 1.0 - d * d));
  float I = (0.62 + 0.38 * limb - 0.28 * maria) * uMoonVis;
  asciiOut(I, 1.0, vec4(0.0, 0.0, 0.0, 1.0), smoothstep(1.0, 0.9, d));
}`;

export function createSky(U, cfg) {
  const group = new THREE.Group();
  const rand = mulberry(777);
  const local = {
    uNight: { value: 0 },
    uSS: { value: cfg.SUPERSAMPLE },
    uMoonPos: { value: new THREE.Vector3(0, 30, -40) },
    uMoonR: { value: 6.3 },
    uMoonVis: { value: 0 },
  };
  const uniforms = { ...U, ...local };

  // étoiles : hémisphère supérieur, plus nombreuses vers le zénith
  const sp = new Float32Array(STAR_COUNT * 3), sm = new Float32Array(STAR_COUNT), sph = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const az = rand() * Math.PI * 2, el = 0.04 + Math.pow(rand(), 1.6) * 1.2; // plus d'étoiles bas sur l'horizon (dans le cadre)
    sp[i * 3] = Math.cos(el) * Math.cos(az) * SKY_R;
    sp[i * 3 + 1] = Math.sin(el) * SKY_R;
    sp[i * 3 + 2] = Math.cos(el) * Math.sin(az) * SKY_R;
    sm[i] = Math.pow(rand(), 2.5) * 0.8 + 0.2;
    sph[i] = rand();
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aMag', new THREE.BufferAttribute(sm, 1));
  sg.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
  const stars = new THREE.Points(sg, asciiShaderMaterial({ vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, uniforms, depthWrite: false }));
  stars.frustumCulled = false;
  stars.renderOrder = -2;

  // lucioles : près du sol, autour de l'arbre
  const fp = new Float32Array(FIREFLIES * 3), fs = new Float32Array(FIREFLIES * 4);
  for (let i = 0; i < FIREFLIES; i++) {
    const a = rand() * Math.PI * 2, r = 1.5 + rand() * 5;
    fp[i * 3] = Math.cos(a) * r; fp[i * 3 + 1] = 0.3 + rand() * 1.6; fp[i * 3 + 2] = Math.sin(a) * r;
    fs.set([rand(), rand(), rand(), rand()], i * 4);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  fg.setAttribute('aSeed', new THREE.BufferAttribute(fs, 4));
  const flies = new THREE.Points(fg, asciiShaderMaterial({ vertexShader: FLY_VERT, fragmentShader: FLY_FRAG, uniforms }));
  flies.frustumCulled = false;

  // lune : disque toujours face caméra
  const mg = new THREE.PlaneGeometry(2, 2);
  const moon = new THREE.Mesh(mg, asciiShaderMaterial({ vertexShader: MOON_VERT, fragmentShader: MOON_FRAG, uniforms, depthWrite: false }));
  moon.frustumCulled = false;
  moon.renderOrder = -1;

  group.add(stars, moon, flies);

  const C = cfg.COLORS;
  const decor = cfg.DECOR_BRIGHTNESS;
  const bgNight = hexToVec3(C.background), bgDay = hexToVec3(C.backgroundDay);
  const NIGHT_BLUE = new THREE.Vector3(-0.012, -0.004, 0.014); // la nuit, le fond bleuit à peine
  // teinte multiplicative de l'éclairage (bois, sol, paysage ; le rose n'en prend qu'un soupçon)
  const TINT = {
    dawn: new THREE.Vector3(1.32, 0.98, 0.8),   // pêche
    day: new THREE.Vector3(1.02, 1, 0.97),
    dusk: new THREE.Vector3(1.38, 0.95, 0.58),  // ambre
    night: new THREE.Vector3(0.6, 0.76, 1.2),   // bleu de lune
  };
  // lueur basse à l'horizon (ajoutée au fond, côté soleil ou lune)
  const GLOW = {
    dawn: new THREE.Vector3(0.2, 0.1, 0.075),
    day: new THREE.Vector3(0.03, 0.042, 0.06),
    dusk: new THREE.Vector3(0.23, 0.11, 0.035),
    night: new THREE.Vector3(0.018, 0.03, 0.07),
  };
  // lumière du ciel reçue par le paysage lointain
  const SKYLIGHT = { dawn: 0.85, day: 1, dusk: 0.85, night: 0.55 };
  const out = { bg: new THREE.Vector3(), tint: new THREE.Vector3(), night: 0, daylight: 0, glow: new THREE.Vector3(), glowDir: new THREE.Vector3(), skyLight: 1 };
  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), moonVis = new THREE.Vector3();

  /** Poids des quatre moments de la journée (somme 1). */
  function weights(day) {
    let dawn = 0, dusk = 0, night = 0;
    if (day < 0.1) { night = 1 - smooth(0, 0.035, day); const dd = smooth(0.05, 0.1, day); dawn = Math.max(0, 1 - night - dd); }
    else if (day < 0.44) { /* jour */ }
    else if (day < 0.6) { night = smooth(0.52, 0.58, day); dusk = smooth(0.44, 0.49, day) * (1 - night); }
    else if (day < 0.97) night = 1;
    else { dawn = smooth(0.97, 1, day); night = 1 - dawn; }
    return { dawn, dusk, night, day: Math.max(0, 1 - dawn - dusk - night) };
  }
  const mix4 = (w, T, o) => o.set(0, 0, 0).addScaledVector(T.dawn, w.dawn).addScaledVector(T.day, w.day).addScaledVector(T.dusk, w.dusk).addScaledVector(T.night, w.night);

  /**
   * day : 0–1 (0 aube, 0.1–0.45 jour, 0.45–0.55 crépuscule, 0.55–1 nuit).
   * Met à jour lumière, fond, teinte ; renvoie l'état pour le rendu ASCII.
   */
  function update(day) {
    // course du soleil sur [0 ; 0.55], de la lune sur [0.5 ; 1.05]
    const sunArc = (day / 0.55) * Math.PI;
    const moonT = ((day - 0.5 + 1) % 1) / 0.55;
    const moonArc = moonT * Math.PI;
    const sunEl = Math.sin(Math.min(Math.PI, Math.max(0, sunArc)));
    const moonEl = moonT <= 1 ? Math.sin(moonArc) : 0;
    sunDir.set(Math.cos(sunArc) * Math.cos(SUN_AZ), 0.08 + sunEl, Math.cos(sunArc) * Math.sin(SUN_AZ) + 0.35).normalize();
    // éclairage lunaire : hauteur réaliste, derrière l'arbre (contre-jour depuis la vue de départ)
    const maz = MOON_AZ + (moonT - 0.5) * 0.6;
    moonDir.set(Math.cos(maz), 0.25 + 0.5 * moonEl, Math.sin(maz)).normalize();
    // disque visible : la caméra plonge d'environ 15°, le ciel visible s'arrête vers +4° ;
    // la lune se lève donc derrière les montagnes du fond, à côté de la couronne
    // à ~24° de l'axe de la vue de départ : à côté de la couronne, dans le champ
    const vaz = MOON_AZ + 0.42 + (moonT - 0.5) * 0.3;
    moonVis.set(Math.cos(vaz), 0.03 + 0.035 * moonEl, Math.sin(vaz)).normalize();

    const daylight = day < 0.55 ? smooth(0, 0.08, day) * (1 - smooth(0.45, 0.55, day)) : 0;
    const night = 1 - smooth(0.0, 0.1, day) * (1 - smooth(0.47, 0.6, day));
    // lumière principale : soleil le jour, lune la nuit (fondu au crépuscule et à l'aube)
    const L = U.uLightDir.value;
    L.copy(sunDir).multiplyScalar(daylight + 0.001).addScaledVector(moonDir, night).normalize();
    // la nuit, l'arbre s'assombrit et ne garde qu'un liseré de lune
    U.uKey.value = 0.34 + 0.42 * daylight + 0.04 * (1 - night);
    U.uAmbient.value = 0.2 + 0.1 * daylight;
    U.uRim.value = 1 + 1.6 * night;

    // teinte et lueur d'horizon : aube pêche, jour neutre, crépuscule ambre, nuit bleue
    const w = weights(day);
    mix4(w, TINT, out.tint);
    mix4(w, GLOW, out.glow).multiplyScalar(decor);
    out.glowDir.copy(sunDir).lerp(moonVis, w.night);
    out.skyLight = SKYLIGHT.dawn * w.dawn + SKYLIGHT.day * w.day + SKYLIGHT.dusk * w.dusk + SKYLIGHT.night * w.night;

    out.bg.lerpVectors(bgNight, bgDay, daylight).addScaledVector(NIGHT_BLUE, w.night);
    out.night = night;
    out.daylight = daylight;

    local.uNight.value = night;
    local.uMoonVis.value = night * smooth(0.0, 0.15, moonEl);
    local.uMoonPos.value.copy(moonVis).multiplyScalar(SKY_R * 0.9);
    return out;
  }

  return { group, update, uniforms: local, setSupersample: (ss) => { local.uSS.value = ss; } };
}

function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
