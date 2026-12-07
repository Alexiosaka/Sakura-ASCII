// Champ de vent partagé : même formule en GLSL (branches, fleurs, herbe) et en JS (pétales).
// Brise de fond = ondes progressives.
// Vent souris = traînée de « bouffées » (GUSTS points du trajet du curseur) : chacune monte en ~60 ms
// puis s'éteint en ~0,35 s, sans jamais repasser par le négatif. Elle fait frémir les rameaux fins
// et les grappes (petites oscillations rapides, déphasées d'une grappe à l'autre), pousse à peine
// dans le sens du geste, et laisse les grosses branches presque immobiles.
import * as THREE from 'three';

export const GUSTS = 8;

export function createSharedUniforms(cfg) {
  return {
    uTime: { value: 0 },
    uBreeze: { value: cfg.BREEZE },
    uBreezeDir: { value: new THREE.Vector2(0.92, 0.38).normalize() },
    uGust: { value: Array.from({ length: GUSTS }, () => new THREE.Vector4(0, -100, 0, 0)) },   // xyz, énergie
    uGustDir: { value: Array.from({ length: GUSTS }, () => new THREE.Vector3(1, 0, 0)) },      // sens du geste
    uGustRadius: { value: 0.95 },
    uMouseVel: { value: new THREE.Vector3() }, // vitesse lissée du curseur (tests, émission de pétales)
    uShake: { value: new THREE.Vector3() },
    uShiver: { value: 0 },                     // frisson global (clic : secousse)
    uFlex: { value: cfg.BRANCH_FLEX },
    uLightDir: { value: new THREE.Vector3(0.45, 0.8, 0.4).normalize() },
    uKey: { value: 0.72 },
    uAmbient: { value: 0.3 },
    uRim: { value: 1 },
    uPixelWorld: { value: 0.001 },
    uCellWorld: { value: 0.003 },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uBacklit: { value: 0 },
    uGrow: { value: 0 },
    uBloomGrow: { value: 0 },
    uBloomScale: { value: 1 },
    uBudness: { value: 0 },
    uThin: { value: 0 },
  };
}

export const WIND_GLSL = /* glsl */ `
uniform float uTime;
uniform float uBreeze;
uniform vec2 uBreezeDir;
uniform vec4 uGust[${GUSTS}];
uniform vec3 uGustDir[${GUSTS}];
uniform float uGustRadius;
uniform vec3 uShake;
uniform float uShiver;
uniform float uFlex;
float gustAt(vec3 p) {
  float ph = dot(p.xz, uBreezeDir);
  float g1 = sin(ph * 0.35 - uTime * 0.9);
  float g2 = sin(dot(p.xz, vec2(-uBreezeDir.y, uBreezeDir.x)) * 0.5 + p.y * 0.3 - uTime * 1.37 + 1.3);
  float g3 = sin(ph * 1.1 - uTime * 2.3 + 2.1);
  return 0.65 + 0.35 * g1 + 0.2 * g2 * g3;
}
// énergie de la rafale souris en p (0 au repos) et son sens moyen
float mouseGust(vec3 p, out vec3 dir) {
  float e = 0.0;
  vec3 d = vec3(0.0);
  float r2 = uGustRadius * uGustRadius;
  for (int i = 0; i < ${GUSTS}; i++) {
    vec4 g = uGust[i];
    if (g.w <= 0.0) continue;
    vec3 q = p - g.xyz;
    float k = g.w * exp(-dot(q, q) / r2);
    e += k;
    d += uGustDir[i] * k;
  }
  dir = e > 1e-4 ? d / e : vec3(0.0);
  return e;
}
vec3 windAt(vec3 p) {
  vec3 gd;
  float e = mouseGust(p, gd);
  return vec3(uBreezeDir.x, 0.0, uBreezeDir.y) * (uBreeze * gustAt(p)) + gd * e * 0.9;
}
// souplesse à la brise de fond : nulle sur le tronc, forte sur les rameaux fins
float flexOf(float path, float flexR) {
  return uFlex * smoothstep(0.9, 4.0, path) * clamp(0.035 / (flexR + 0.008), 0.0, 2.6);
}
// réponse au frisson : quasi nulle pour une branche de plus de 4 cm de rayon
float shiverOf(float path, float flexR) {
  float t = clamp(0.028 / (flexR + 0.006), 0.0, 3.0);
  return uFlex * smoothstep(1.2, 3.2, path) * t * t * 0.33;
}
// phase lisse dans l'espace : une grappe et son rameau vibrent ensemble, les grappes voisines non
float shiverPhase(vec3 p) {
  vec2 a = p.xz * 2.3 + vec2(p.y * 1.7, -p.y * 1.1);
  vec2 i = floor(a), f = fract(a);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float h00 = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float h10 = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float h01 = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float h11 = fract(sin(dot(i + 1.0, vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(h00, h10, u.x), mix(h01, h11, u.x), u.y) * 12.566;
}
vec3 branchDisp(vec3 p, float path, float flexR, float phase) {
  vec3 d = vec3(0.0);
  float f = flexOf(path, flexR);
  if (f > 0.0) {
    vec3 w = vec3(uBreezeDir.x, 0.0, uBreezeDir.y) * (uBreeze * gustAt(p));
    w /= max(1.0, length(w) / 1.6); // une brise forte plie sans casser
    float flutter = sin(uTime * (1.2 + fract(phase * 7.0) * 0.6) + phase * 6.2831 + path * 0.9);
    d = w * f * (0.09 + 0.012 * flutter) + uShake * f;
  }
  float s = shiverOf(path, flexR);
  if (s > 0.0) {
    vec3 gd;
    float e = min(mouseGust(p, gd), 2.2) + uShiver;
    if (e > 0.002) {
      float ph = shiverPhase(p);
      // trois fréquences non multiples (5,3, 6,5 et 8,7 Hz) : frémissement irrégulier, sans dérive
      float a = sin(uTime * 33.3 + ph), b = sin(uTime * 54.7 + ph * 1.7 + 1.3), c = sin(uTime * 41.0 + ph * 2.3 + 2.1);
      vec3 jig = vec3(a * 0.6 + b * 0.4, 0.5 * c, b * 0.6 - a * 0.4);
      // poussée dans le sens du geste : proportionnelle à l'énergie, donc retour au repos sans dépasser
      d += s * e * (gd * 0.028 + jig * 0.022);
    }
  }
  d.y -= 0.35 * dot(d.xz, d.xz);
  return d;
}`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Énergie de la rafale souris en (x, y, z) ; dir reçoit le sens moyen. */
export function mouseGustJS(U, x, y, z, dir) {
  const G = U.uGust.value, D = U.uGustDir.value, r2 = U.uGustRadius.value ** 2;
  let e = 0, dx = 0, dy = 0, dz = 0;
  for (let i = 0; i < G.length; i++) {
    const g = G[i];
    if (g.w <= 0) continue;
    const qx = x - g.x, qy = y - g.y, qz = z - g.z;
    const k = g.w * Math.exp(-(qx * qx + qy * qy + qz * qz) / r2);
    e += k; dx += D[i].x * k; dy += D[i].y * k; dz += D[i].z * k;
  }
  if (dir) { const s = e > 1e-4 ? 1 / e : 0; dir[0] = dx * s; dir[1] = dy * s; dir[2] = dz * s; }
  return e;
}

// Même champ côté JS (pour les pétales). out : tableau [x, y, z]
const tmpD = [0, 0, 0];
export function windAt(U, x, y, z, out) {
  const t = U.uTime.value, b = U.uBreeze.value, dir = U.uBreezeDir.value;
  const ph = x * dir.x + z * dir.y;
  const g1 = Math.sin(ph * 0.35 - t * 0.9);
  const g2 = Math.sin((x * -dir.y + z * dir.x) * 0.5 + y * 0.3 - t * 1.37 + 1.3);
  const g3 = Math.sin(ph * 1.1 - t * 2.3 + 2.1);
  const g = b * (0.65 + 0.35 * g1 + 0.2 * g2 * g3);
  const e = mouseGustJS(U, x, y, z, tmpD) * 0.9;
  out[0] = dir.x * g + tmpD[0] * e;
  out[1] = tmpD[1] * e;
  out[2] = dir.y * g + tmpD[2] * e;
  return out;
}

/** Réplique JS de la part « brise + secousse » de branchDisp (point d'attache d'un pétale qui se détache). */
export function branchDispJS(U, x, y, z, path, flexR, phase, out) {
  const f = U.uFlex.value * smooth(0.9, 4.0, path) * Math.min(2.6, Math.max(0, 0.035 / (flexR + 0.008)));
  if (f <= 0) { out[0] = out[1] = out[2] = 0; return out; }
  const t = U.uTime.value, b = U.uBreeze.value, dir = U.uBreezeDir.value;
  const ph = x * dir.x + z * dir.y;
  const g = b * (0.65 + 0.35 * Math.sin(ph * 0.35 - t * 0.9)
    + 0.2 * Math.sin((x * -dir.y + z * dir.x) * 0.5 + y * 0.3 - t * 1.37 + 1.3) * Math.sin(ph * 1.1 - t * 2.3 + 2.1));
  const k = 1 / Math.max(1, Math.abs(g) / 1.6);
  const fl = Math.sin(t * (1.2 + ((phase * 7) % 1) * 0.6) + phase * 6.2831 + path * 0.9);
  const a = f * (0.09 + 0.012 * fl) * k * g, s = U.uShake.value;
  out[0] = dir.x * a + s.x * f; out[1] = s.y * f; out[2] = dir.y * a + s.z * f;
  out[1] -= 0.35 * (out[0] * out[0] + out[2] * out[2]);
  return out;
}

export const LIGHT_GLSL = /* glsl */ `
uniform vec3 uLightDir;
uniform float uKey;
uniform float uAmbient;
uniform float uPixelWorld;
uniform float uCellWorld; // hauteur d'une case de caractère, en mètres à 1 m de distance
uniform vec2 uViewport;   // taille de la cible de rendu de la scène, en pixels
uniform float uBacklit; // 0 = lumière dans le dos de la caméra, 1 = caméra face à la lumière
uniform float uRim;     // renfort du liseré (la nuit : liseré de lune)
// Appoint venant de la caméra + liseré de contre-jour : l'arbre reste lisible sous tous les angles.
// n : normale, V : direction vers la caméra. Renvoie l'éclairage d'appoint à ajouter.
float fillRim(vec3 n, vec3 V, float fill, float rimBase, float rimBack) {
  float facing = max(dot(n, V), 0.0);
  float rim = pow(1.0 - facing, 2.2);
  return fill * facing * (0.6 + 0.3 * uBacklit) + rim * (rimBase + rimBack * uBacklit) * uRim;
}`;

export const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + 1.0), u.x), u.y);
}`;
