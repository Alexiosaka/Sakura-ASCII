// Ciel et cycle jour/nuit : soleil puis lune comme lumière principale, lune en disque ASCII,
// étoiles fixes (scintillement lent et déterministe), lucioles la nuit, teinte de l'éclairage.
// Le fond reste sombre : le jour se lit dans la lumière (teinte du décor, voile lumineux côté soleil,
// sans disque), le couchant dans un dégradé orange → rose → violet, un soleil bas surexposé à demi caché
// par les crêtes, des rayons, un contre-jour doré et des nuages fins en caractères éclairés par en dessous.
// Le rose est protégé : il ne prend qu'un soupçon de teinte (un peu plus chaud au couchant).
import * as THREE from 'three';
import { asciiShaderMaterial, hexToVec3 } from '../ascii/AsciiRenderer.js';
import { LIGHT_GLSL, NOISE_GLSL } from './wind.js';

const STAR_COUNT = 650;
const FIREFLIES = 28;
const SKY_R = 150;          // au-delà des montagnes du fond (anneaux de 44 à 96 m)
const MOON_AZ = -1.92;     // azimut moyen de la lune (radians) : derrière l'arbre vu de la caméra de départ
const DEG = Math.PI / 180;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const STAR_VERT = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uSS;
uniform vec2 uViewport; // taille de la cible de la scène (cases × SS)
// cale une position (espace de découpe) au centre de sa case de caractère : un point lumineux
// reste entier dans une seule case et saute de case en case quand la caméra tourne (aucun fourmillement)
vec4 snapToCell(vec4 clip) {
  vec2 grid = uViewport / uSS;
  vec2 ndc = clip.xy / clip.w;
  vec2 cell = floor((ndc * 0.5 + 0.5) * grid);
  return vec4(((cell + 0.5) / grid * 2.0 - 1.0) * clip.w, clip.zw);
}
in float aMag;
in float aPhase;
out float vI;
void main() {
  // scintillement lent (période de 8 à 20 s), sans aléatoire d'une image à l'autre
  float tw = 0.75 + 0.25 * sin(uTime * (0.3 + aPhase * 0.5) + aPhase * 40.0);
  vI = uNight * aMag * tw;
  // une case entière : la couverture ne dépend plus de la position du point dans la case
  gl_PointSize = uSS;
  gl_Position = snapToCell(projectionMatrix * viewMatrix * vec4(position, 1.0));
}`;
const STAR_FRAG = /* glsl */ `
in float vI;
void main() {
  if (vI < 0.02) discard;
  // les étoiles restent dans les paliers légers (. ' : + *) : un point lumineux, jamais un gros glyphe
  asciiOut(min(0.62, 0.22 + vI * 0.55), 0.0, vec4(0.0, 0.0, 0.0, 1.0), 1.0);
}`;

const FLY_VERT = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uSS;
uniform vec2 uViewport; // taille de la cible de la scène (cases × SS)
// cale une position (espace de découpe) au centre de sa case de caractère : un point lumineux
// reste entier dans une seule case et saute de case en case quand la caméra tourne (aucun fourmillement)
vec4 snapToCell(vec4 clip) {
  vec2 grid = uViewport / uSS;
  vec2 ndc = clip.xy / clip.w;
  vec2 cell = floor((ndc * 0.5 + 0.5) * grid);
  return vec4(((cell + 0.5) / grid * 2.0 - 1.0) * clip.w, clip.zw);
}
in vec4 aSeed;
out float vI;
void main() {
  float t = uTime;
  vec3 p = position + vec3(sin(t * 0.21 + aSeed.x * 6.3) * 0.9, sin(t * 0.37 + aSeed.y * 6.3) * 0.35, cos(t * 0.17 + aSeed.z * 6.3) * 0.9);
  float blink = pow(max(0.0, sin(t * (0.45 + aSeed.w * 0.3) + aSeed.x * 20.0)), 6.0);
  vI = uNight * blink;
  gl_PointSize = uSS;
  gl_Position = snapToCell(projectionMatrix * viewMatrix * vec4(p, 1.0));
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
uniform float uSS;
uniform vec2 uViewport; // taille de la cible de la scène (cases × SS)
// cale une position (espace de découpe) au centre de sa case de caractère : un point lumineux
// reste entier dans une seule case et saute de case en case quand la caméra tourne (aucun fourmillement)
vec4 snapToCell(vec4 clip) {
  vec2 grid = uViewport / uSS;
  vec2 ndc = clip.xy / clip.w;
  vec2 cell = floor((ndc * 0.5 + 0.5) * grid);
  return vec4(((cell + 0.5) / grid * 2.0 - 1.0) * clip.w, clip.zw);
}
out vec2 vUv;
void main() {
  vUv = position.xy;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = uMoonPos + (right * position.x + up * position.y) * uMoonR;
  // session 6 : la lune n'est plus calée sur la grille (elle avançait par sauts d'une case entière, très visibles
  // pour un disque) ; elle glisse au pixel près : son disque doux et son halo sont dessinés dans la passe du ciel,
  // ses ronds (rayon continu, zone morte) par-dessus. Les étoiles et les lucioles, elles, restent calées.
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
  // variantes de glyphe tirées des mers lunaires (motif fixé au disque) : pas d'aplat d'un même glyphe
  asciiExtra(vec2(1.0, 0.0), 0.0, smoothstep(0.25, 0.75, vnoise(vUv * 3.1 + 7.7)), 0.0);
  asciiOut(I, 1.0, vec4(0.0, 0.0, 0.0, 1.0), smoothstep(1.0, 0.9, d));
}`;

// Nappe de nuages fins, vue dans la direction dir (depuis le centre de la scène) : stries projetées sur un
// plan de ciel (écrasées par la perspective près de l'horizon), étirées le long du vent, dérive très lente.
// Même champ pour les nuages en caractères (dôme ancré dans le monde) et pour l'option en pixels.
// Renvoie (densité 0–1, éclairement par en dessous 0–1 : côté soleil).
const CLOUD_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec2 uCloudDrift;
vec2 cloudQ(vec3 dir) {
  vec2 p = dir.xz / max(dir.y, 0.03) * 0.6;
  vec2 w = vec2(0.92, 0.38) / length(vec2(0.92, 0.38));
  vec2 q = vec2(w.x * p.x + w.y * p.y, -w.y * p.x + w.x * p.y);
  return q * vec2(0.16, 1.6) + uCloudDrift;
}
vec2 cloudField(vec3 dir, vec2 q) {
  float el = dir.y;
  if (el < 0.008) return vec2(0.0);
  float n = vnoise(q) * 0.6 + vnoise(q * 2.3 + 4.0) * 0.3 + vnoise(q * 5.1 + 9.0) * 0.1;
  float d = smoothstep(0.56, 0.78, n) * smoothstep(0.012, 0.045, el) * (1.0 - smoothstep(0.3, 0.6, el));
  vec2 h = dir.xz / max(length(dir.xz), 1e-4), s = uSunDir.xz / max(length(uSunDir.xz), 1e-4);
  return vec2(d, pow(max(0.5 + 0.5 * dot(h, s), 0.0), 2.0));
}`;

// Ciel (passe ciel du rendu ASCII, en pixels lisses) : fond sombre, lueur basse d'horizon, voile lumineux du
// soleil le jour (aucun disque), dégradé orange → rose → violet du couchant, soleil bas surexposé sans contour.
// Renvoie aussi l'éblouissement (proximité du soleil), utilisé pour les glyphes (surexposition, contre-jour).
const SKY_GLSL = /* glsl */ `
${NOISE_GLSL}
${CLOUD_GLSL}
uniform vec3 uBg;
uniform vec3 uHzColor;
uniform vec3 uHzDir;
uniform vec3 uSunVeil;   // lueur du soleil le jour (couleur × force)
uniform vec3 uSunCore;   // cœur et halo du soleil bas (couleur × force)
uniform vec3 uSkyLow;    // dégradé du couchant (couleurs × force), de l'horizon vers le haut
uniform vec3 uSkyMid;
uniform vec3 uSkyHigh;
uniform float uDusk;     // part du couchant (ou de l'aube) dans le ciel
uniform vec2 uGlare;     // éblouissement : jour, couchant
uniform float uCloudPix; // nuages en pixels (option ; 0 quand ils sont en caractères)
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform vec3 uMoonPos;   // lune : centre (monde), rayon, visibilité, couleur du disque doux et du halo
uniform float uMoonR;
uniform float uMoonVis;
uniform vec3 uMoonGlow;
// lumière du soleil bas (cœur et halos), sortie à part par la passe ciel
vec3 skyLight = vec3(0.0);
vec3 skyCompress(vec3 col) {
  vec3 k = vec3(0.62);
  return mix(col, k + (1.0 - k) * (1.0 - exp(-(col - k) / (1.0 - k))), step(k, col));
}
vec4 skyColor(vec3 dir) {
  skyLight = vec3(0.0);
  float el = dir.y;
  vec2 h = dir.xz / max(length(dir.xz), 1e-4);
  vec3 col = uBg;
  // lueur basse d'horizon, côté astre (comme avant la passe ciel)
  float band = exp(-max(el + 0.01, 0.0) / 0.075) * smoothstep(-0.16, -0.01, el);
  vec2 hz = uHzDir.xz / max(length(uHzDir.xz), 1e-4);
  col += uHzColor * band * (0.3 + 0.7 * pow(max(0.5 + 0.5 * dot(h, hz), 0.0), 2.0));

  float cosA = dot(dir, uSunDir);
  float ang = acos(clamp(cosA, -1.0, 1.0));
  float above = smoothstep(-0.05, 0.02, el);
  // soleil du jour : un voile très large (≈ 90°) qui éclaircit tout le ciel côté soleil, plus un lobe moyen
  // (≈ 13°) ; aucun bord, aucun disque
  // le voile se concentre du côté du soleil : on devine d'où vient la lumière, même hors champ
  float wide = pow(max(0.5 + 0.5 * cosA, 0.0), 4.0);
  float mid = exp(-ang * ang / 0.28);              // ≈ 30°
  float near = exp(-ang * ang / 0.05);             // ≈ 13° : légère surexposition autour du soleil
  col += uSunVeil * (0.4 * wide + 0.5 * mid + 0.35 * near) * (0.8 + 0.2 * exp(-max(el, 0.0) / 0.2)) * above;
  float glare = uGlare.x * (0.3 * wide + 0.45 * mid + 0.5 * near);

  // couchant : dégradé selon la hauteur, chaud et intense côté soleil, violet et sombre à l'opposé
  vec2 sh = uSunDir.xz / max(length(uSunDir.xz), 1e-4);
  float side = 0.5 + 0.5 * dot(h, sh);
  float warm = pow(max(side, 0.0), 1.6); // base bornée : pow d'un négatif (arrondi, point anti-solaire) donnerait NaN
  float e = clamp(max(el, 0.0) / 0.22, 0.0, 1.0);
  vec3 grad = mix(uSkyLow, uSkyMid, smoothstep(0.0, 0.4, e));
  grad = mix(grad, uSkyHigh, smoothstep(0.35, 1.0, e));
  grad = mix(uSkyHigh * 0.8 + uSkyMid * 0.25, grad, warm) * mix(0.4, 1.0, warm);
  col += grad * uDusk * above;

  // soleil bas : cœur surexposé (≈ 1,6°) fondu dans deux halos, sans contour net ; coupé par l'horizon.
  // Rendu à part (skyLight) : c'est la seule lumière du ciel que les solides proches et les reliefs cachent.
  float core = exp(-ang * ang / (0.045 * 0.045));
  float halo = exp(-ang / 0.07);
  float halo2 = exp(-ang / 0.3);
  vec3 lit = col + uSunCore * (0.9 * core + 0.75 * halo + 0.22 * halo2) * smoothstep(-0.04, 0.005, el);
  glare = max(glare, uGlare.y * min(1.0, core + 0.6 * halo + 0.45 * halo2));

  // lune : disque doux (sa sous-couche, sous ses ronds) et halo, au pixel près : elle glisse sans saut
  if (uMoonVis > 0.001) {
    vec3 md = uMoonPos - uCamPos;
    float mdist = length(md);
    float x = acos(clamp(dot(dir, md / mdist), -1.0, 1.0)) / atan(uMoonR / mdist); // distance au centre, en rayons
    float disc = 1.0 - smoothstep(0.85, 1.05, x);
    float mhalo = exp(-max(x - 1.0, 0.0) * 1.4) * (1.0 - disc);
    vec3 mc = uMoonGlow * uMoonVis * (0.22 * disc + 0.12 * mhalo);
    col += mc;
    lit += mc;
  }

  // option : nuages fins en pixels (par défaut ils sont en caractères, dans la scène)
  if (uCloudPix > 0.0) {
    vec2 c = cloudField(dir, cloudQ(dir));
    vec3 cc = mix(uCloudShade, uCloudLit, c.y);
    float ca = c.x * uCloudPix * 0.85;
    col = mix(col, cc, ca);
    lit = mix(lit, cc, ca);
  }
  // hautes lumières compressées en douceur (le soleil ne sature jamais en disque blanc à bord net) ;
  // lumière du soleil = ciel éclairé compressé − ciel de base compressé (la somme redonne le ciel d'avant)
  vec3 base = skyCompress(col);
  skyLight = max(skyCompress(lit) - base, 0.0);
  return vec4(base, clamp(glare, 0.0, 1.0));
}`;

// Nuages en caractères : un dôme (rayon 200 m, au-delà des montagnes) ancré dans le monde ; seule la nappe
// de stries y dépose un semis léger de glyphes (famille 8), plus dense là où la strie est épaisse.
const CLOUD_VERT = /* glsl */ `
out vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const CLOUD_FRAG = /* glsl */ `
${LIGHT_GLSL}
${NOISE_GLSL}
${CLOUD_GLSL}
uniform float uCloudAmt;  // présence des nuages (cycle × réglage)
uniform float uDusk;
in vec3 vW;
void main() {
  vec3 dir = normalize(vW);
  vec2 q = cloudQ(dir);
  vec2 c = cloudField(dir, q);
  float d = c.x * uCloudAmt;
  if (d < 0.02) discard;
  // grain ancré dans le ciel (azimut, hauteur), à l'échelle d'environ une case et demie À L'ÉCRAN (isotrope :
  // pas étiré comme la strie) : un semis, pas un aplat ; il glisse avec le ciel quand la caméra tourne
  float az = atan(dir.z, dir.x);
  vec2 ae = vec2(az / (uCellWorld * 0.55), asin(clamp(dir.y, -1.0, 1.0)) / uCellWorld);
  float grain = vnoise(ae / 2.2 + 3.7);
  float lit = c.y * uDusk;
  // présence : seulement là où le grain dépasse un seuil qui baisse quand la strie s'épaissit
  float thr = 1.0 - 0.5 * d;
  float cov = smoothstep(thr - 0.05, thr + 0.05, grain);
  if (cov < 0.01) discard;
  float I = (0.24 + 0.36 * d) * mix(0.9, 1.2, lit);
  // variante tirée d'un second grain (hauteurs différentes : point, apostrophe, tiret, tilde), pour qu'aucune rangée ne s'aligne
  float pat = vnoise(ae / 3.0 + 11.3); // ≈ 3 cases : plus fin, il « crépiterait » en rotation
  asciiExtra(vec2(1.0, 0.0), 0.0, pat, 0.0);
  asciiOutX3(I, lit, vec4(0.0), vec4(0.0), vec4(1.0, 0.0, 0.0, 0.0), cov, 0.0);
}`;

// Course du soleil, pensée pour la vue de départ (caméra à l'azimut 20°, regard vers −110° dans le plan xz) :
// lever derrière la caméra à droite, passage à gauche de la vue (culmination ≈ 38°, ≈ 80° à gauche de l'axe),
// coucher dans le champ, ≈ 22° à gauche de l'axe (à l'opposé de la lune, qui se lève à droite).
const SUN = {
  riseAz: 30 * DEG,       // azimut du lever (atan2(z, x), radians)
  setAz: -132 * DEG,      // azimut du coucher
  culm: 0.5,              // fraction de la course à la culmination (l'azimut y vaut ≈ 180°)
  elMax: 38 * DEG,        // hauteur à la culmination (assez bas pour que la lueur atteigne le ciel visible)
  rise: 0.025,            // jour du lever (0–1)
  set: 0.515,             // jour du coucher (hauteur 0)
  minLightEl: 6 * DEG,    // l'ombrage de la scène ne descend pas sous cette hauteur
};
function sunCourse(day, out) {
  const s = (day - SUN.rise) / (SUN.set - SUN.rise);
  // azimut : du lever au coucher en passant par la gauche de la vue de départ (sens des azimuts croissants)
  const span = ((SUN.setAz - SUN.riseAz) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const sc = Math.min(1.15, Math.max(-0.15, s));
  const f = 1 - Math.pow(1 - Math.min(1, Math.max(0, sc)), 2.2) + (sc > 1 ? (sc - 1) * 0.3 : 0) + (sc < 0 ? sc * 0.3 : 0);
  const az = SUN.riseAz + span * f;
  // hauteur : le soleil s'attarde près de l'horizon (sin^1,4), puis passe dessous
  let el;
  if (s >= 0 && s <= 1) el = SUN.elMax * Math.pow(Math.sin(Math.PI * s), 1.4);
  else el = -Math.min(0.3, Math.abs(s < 0 ? s : s - 1) * 1.05);
  out.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  return el;
}

export function createSky(U, cfg) {
  const group = new THREE.Group();
  const rand = mulberry(777);
  const C = cfg.COLORS;
  const S = cfg.SKY;
  const local = {
    uNight: { value: 0 },
    uSS: { value: cfg.SUPERSAMPLE },
    uMoonPos: { value: new THREE.Vector3(0, 30, -40) },
    uMoonR: { value: 6.3 },
    uMoonVis: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uCloudDrift: { value: new THREE.Vector2() },
    uCloudAmt: { value: 0 },
    uDusk: { value: 0 },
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

  // nuages en caractères : dôme de 1° à 40° de hauteur, vu de l'intérieur
  const cg = new THREE.SphereGeometry(200, 128, 16, 0, Math.PI * 2, Math.PI / 2 - 0.7, 0.7 - 0.012);
  const clouds = new THREE.Mesh(cg, asciiShaderMaterial({ vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, uniforms, side: THREE.BackSide, depthWrite: false }));
  clouds.frustumCulled = false;
  clouds.renderOrder = -1;
  clouds.visible = S.clouds > 0 && S.cloudsAsText;

  group.add(stars, moon, flies, clouds);

  const decor = cfg.DECOR_BRIGHTNESS;
  const hex = (h) => hexToVec3(h);
  const bgNight = hex(C.background), bgDay = hex(C.backgroundDay);
  const NIGHT_BLUE = new THREE.Vector3(-0.012, -0.004, 0.014); // la nuit, le fond bleuit à peine
  // teinte multiplicative de l'éclairage (bois, sol, paysage ; le rose n'en prend qu'un soupçon)
  const TINT = {
    dawn: new THREE.Vector3(1.32, 0.98, 0.8),   // pêche
    day: new THREE.Vector3(1.02, 1, 0.97),
    dusk: new THREE.Vector3(1.42, 0.98, 0.62),  // or
    night: new THREE.Vector3(0.6, 0.76, 1.2),   // bleu de lune
  };
  // teinte des ombres au couchant (normalisée : elle colore sans assombrir)
  const sd = hex(C.shadowDusk);
  const shadowDusk = sd.clone().multiplyScalar(1 / Math.max(1e-3, 0.2126 * sd.x + 0.7152 * sd.y + 0.0722 * sd.z));
  // lueur basse à l'horizon (ajoutée au fond, côté soleil ou lune)
  const GLOW = {
    dawn: new THREE.Vector3(0.2, 0.1, 0.075),
    day: new THREE.Vector3(0.03, 0.042, 0.06),
    dusk: new THREE.Vector3(0.23, 0.11, 0.035),
    night: new THREE.Vector3(0.018, 0.03, 0.07),
  };
  // lumière du ciel reçue par le paysage lointain
  const SKYLIGHT = { dawn: 0.85, day: 1, dusk: 0.85, night: 0.55 };
  const sunVeil = hex(C.sunDay), sunCore = hex(C.sunCore);
  const skyLow = hex(C.sunsetLow), skyMid = hex(C.sunsetMid), skyHigh = hex(C.sunsetHigh);
  const cloudLit = hex(C.sunsetCloud), backlight = hex(C.backlight);
  const out = {
    bg: new THREE.Vector3(), tint: new THREE.Vector3(), tintShadow: new THREE.Vector3(), night: 0, daylight: 0,
    glow: new THREE.Vector3(), glowDir: new THREE.Vector3(), skyLight: 1, dusk: 0, sunDir: new THREE.Vector3(),
    rays: new THREE.Vector3(), glare: new THREE.Vector3(), backlight: new THREE.Vector3(), petalSpark: 0, petalGlow: 0,
    veil: new THREE.Vector3(), veilSky: 0,
  };
  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), moonVis = new THREE.Vector3(), lightSun = new THREE.Vector3();

  // uniforms de la passe ciel (objets partagés avec le rendu ASCII)
  const skyU = {
    uBg: { value: out.bg }, uHzColor: { value: out.glow }, uHzDir: { value: out.glowDir },
    uSunDir: local.uSunDir, uCloudDrift: local.uCloudDrift, uDusk: local.uDusk,
    uSunVeil: { value: new THREE.Vector3() }, uSunCore: { value: new THREE.Vector3() },
    uSkyLow: { value: new THREE.Vector3() }, uSkyMid: { value: new THREE.Vector3() }, uSkyHigh: { value: new THREE.Vector3() },
    uGlare: { value: new THREE.Vector2() },
    uCloudPix: { value: 0 }, uCloudLit: { value: cloudLit.clone() }, uCloudShade: { value: hex(C.cloud) },
    uMoonPos: local.uMoonPos, uMoonR: local.uMoonR, uMoonVis: local.uMoonVis, uMoonGlow: { value: hex(C.moon) },
  };

  /** Poids des quatre moments de la journée (somme 1). */
  function weights(day) {
    let dawn = 0, dusk = 0, night = 0;
    if (day < 0.1) { night = 1 - smooth(0, 0.035, day); const dd = smooth(0.05, 0.1, day); dawn = Math.max(0, 1 - night - dd); }
    else if (day < 0.43) { /* jour */ }
    else if (day < 0.62) { night = smooth(0.53, 0.6, day); dusk = smooth(0.43, 0.48, day) * (1 - night); }
    else if (day < 0.97) night = 1;
    else { dawn = smooth(0.97, 1, day); night = 1 - dawn; }
    return { dawn, dusk, night, day: Math.max(0, 1 - dawn - dusk - night) };
  }
  const mix4 = (w, T, o) => o.set(0, 0, 0).addScaledVector(T.dawn, w.dawn).addScaledVector(T.day, w.day).addScaledVector(T.dusk, w.dusk).addScaledVector(T.night, w.night);

  /**
   * day : 0–1 (0 aube, 0,1–0,43 jour, 0,43–0,55 couchant, puis nuit).
   * Met à jour lumière, fond, ciel, teinte ; renvoie l'état pour le rendu ASCII.
   */
  function update(day, time = 0) {
    const sunEl = sunCourse(day, sunDir);
    // lune : course sur [0,5 ; 1,05]
    const moonT = ((day - 0.5 + 1) % 1) / 0.55;
    const moonArc = moonT * Math.PI;
    const moonEl = moonT <= 1 ? Math.sin(moonArc) : 0;
    // éclairage lunaire : hauteur réaliste, derrière l'arbre (contre-jour depuis la vue de départ)
    const maz = MOON_AZ + (moonT - 0.5) * 0.6;
    moonDir.set(Math.cos(maz), 0.25 + 0.5 * moonEl, Math.sin(maz)).normalize();
    // disque visible : la lune se lève derrière les montagnes du fond, à droite de la couronne
    const vaz = MOON_AZ + 0.42 + (moonT - 0.5) * 0.3;
    moonVis.set(Math.cos(vaz), 0.03 + 0.035 * moonEl, Math.sin(vaz)).normalize();

    const daylight = day < 0.6 ? smooth(0, 0.08, day) * (1 - smooth(0.47, 0.56, day)) : 0;
    const night = 1 - smooth(0.0, 0.1, day) * (1 - smooth(0.5, 0.6, day));
    // lumière principale : soleil le jour (hauteur bornée pour l'ombrage), lune la nuit
    const el = Math.max(sunEl, SUN.minLightEl);
    lightSun.set(sunDir.x, 0, sunDir.z).normalize().multiplyScalar(Math.cos(el)).setY(Math.sin(el));
    const L = U.uLightDir.value;
    L.copy(lightSun).multiplyScalar(daylight + 0.001).addScaledVector(moonDir, night).normalize();
    // la nuit, l'arbre s'assombrit et ne garde qu'un liseré de lune
    U.uKey.value = 0.34 + 0.42 * daylight + 0.04 * (1 - night);
    U.uAmbient.value = 0.2 + 0.1 * daylight;
    U.uRim.value = 1 + 1.6 * night;

    // teinte et lueur d'horizon : aube pêche, jour neutre, couchant or, nuit bleue
    const w = weights(day);
    const glowAmt = w.dawn + w.dusk; // couchant ou aube
    mix4(w, TINT, out.tint);
    // ombres : violettes au couchant (et un peu à l'aube), sinon la même teinte que la lumière
    out.tintShadow.copy(out.tint).lerp(out.tint.clone().multiply(shadowDusk), Math.min(1, w.dusk + 0.5 * w.dawn) * S.sunset);
    mix4(w, GLOW, out.glow).multiplyScalar(decor);
    out.glowDir.copy(sunDir).lerp(moonVis, w.night);
    out.skyLight = SKYLIGHT.dawn * w.dawn + SKYLIGHT.day * w.day + SKYLIGHT.dusk * w.dusk + SKYLIGHT.night * w.night;
    out.bg.lerpVectors(bgNight, bgDay, daylight).addScaledVector(NIGHT_BLUE, w.night);
    out.night = night;
    out.daylight = daylight;
    out.dusk = glowAmt;
    out.sunDir.copy(sunDir);

    // ciel : voile du soleil le jour (s'éteint quand il est bas), couchant et soleil bas
    const sunUp = smooth(-0.06, 0.02, sunEl);
    const high = smooth(0.08, 0.35, sunEl);  // le voile du jour s'efface quand le couchant prend le relais
    skyU.uSunVeil.value.copy(sunVeil).multiplyScalar(0.36 * S.sun * w.day * high + 0.06 * S.sun * glowAmt * sunUp);
    const low = 1 - smooth(0.12, 0.3, sunEl); // le cœur du soleil n'existe que bas sur l'horizon
    // l'aube garde un ciel plus léger que le couchant (le soleil se lève derrière la vue de départ)
    const dk = (w.dusk + 0.45 * w.dawn) * S.sunset;
    skyU.uSunCore.value.copy(sunCore).multiplyScalar(0.36 * dk * low * smooth(-0.07, -0.005, sunEl));
    // le dégradé se renforce quand le soleil descend, et survit un peu au coucher (rémanence)
    const grad = dk * (0.55 + 0.45 * (1 - smooth(0.0, 0.25, sunEl)));
    skyU.uSkyLow.value.copy(skyLow).multiplyScalar(0.42 * grad);
    skyU.uSkyMid.value.copy(skyMid).multiplyScalar(0.3 * grad);
    skyU.uSkyHigh.value.copy(skyHigh).multiplyScalar(0.32 * grad);
    skyU.uGlare.value.set(0.35 * S.sun * w.day * high, 0.9 * dk * low * sunUp);
    local.uDusk.value = glowAmt;
    local.uSunDir.value.copy(sunDir);

    // nuages : surtout au couchant, quelques-uns le jour et à l'aube, aucun la nuit
    const cloudAmt = S.clouds * (0.35 * w.day + 1.0 * w.dusk + 0.6 * w.dawn);
    local.uCloudAmt.value = cloudAmt;
    skyU.uCloudPix.value = S.cloudsAsText ? 0 : cloudAmt;
    skyU.uCloudLit.value.copy(cloudLit).lerp(hex(C.cloud), 1 - glowAmt);
    // dérive très lente (≈ une case en dix secondes) ; figée si le mouvement est réduit
    local.uCloudDrift.value.set(time * 0.004, time * 0.0015);

    // lumière du soleil bas sur les glyphes : rayons, éblouissement, contre-jour doré, pétales qui s'allument
    const lowSun = dk * low * sunUp;
    // rayons crépusculaires : surtout quand le soleil passe derrière les crêtes, et un peu après le coucher
    const behind = 0.35 + 0.65 * smooth(0.06, -0.01, sunEl);
    out.rays.copy(backlight).multiplyScalar(0.075 * S.rays * dk * behind * smooth(-0.09, -0.02, sunEl));
    out.glare.copy(sunVeil).multiplyScalar(0.06 * S.sun * w.day * high).addScaledVector(sunCore, 0.1 * lowSun);
    out.backlight.copy(backlight).multiplyScalar(1.15 * lowSun);
    out.petalSpark = 0.9 * lowSun;
    out.petalGlow = 1.2 * lowSun;
    // voile de brume : couleur de la brume le jour, du ciel au couchant
    out.veil.copy(hex(C.haze)).multiply(out.tint).multiplyScalar((0.1 + 0.08 * glowAmt) * (0.5 + 0.5 * out.skyLight) * decor);
    out.veilSky = Math.min(1, dk);

    local.uNight.value = night;
    local.uMoonVis.value = night * smooth(0.0, 0.15, moonEl);
    local.uMoonPos.value.copy(moonVis).multiplyScalar(SKY_R * 0.9);
    return out;
  }

  // vue tournée vers le soleil (tests) : azimut de la caméra (convention des contrôles, degrés)
  function sunCameraAz(day) {
    sunCourse(day, sunDir);
    // la caméra regarde vers −(sin az, cos az) : on la place à l'opposé du soleil
    return (Math.atan2(-sunDir.x, -sunDir.z) * 180) / Math.PI;
  }

  return { group, update, uniforms: local, skyGlsl: SKY_GLSL, skyUniforms: skyU, sunCameraAz,
    setSupersample: (ss) => { local.uSS.value = ss; } };
}

function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
