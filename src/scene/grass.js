// Herbe du premier plan : de vrais brins (quadrilatères effilés) groupés en touffes, semés une fois pour
// toutes autour de l'arbre (0,8 à 26 m). Vus en perspective, ils gardent leur hauteur à l'écran : des
// traits verticaux ou penchés (| / \) en bouquets, à pointes ocre, au lieu des taches au sol d'avant.
// Le vent (brise en vagues + rafale souris) les couche dans le vertex shader. Au-delà de ~20 m ils
// raccourcissent et laissent la place au semis lointain du sol (ground.js).
import * as THREE from 'three';
import { asciiShaderMaterial } from '../ascii/AsciiRenderer.js';
import { WIND_GLSL, LIGHT_GLSL, NOISE_GLSL } from './wind.js';
import { createRng } from './rng.js';

const RMIN = 0.8, RMAX = 22;
const CELL = 0.62;              // maille du semis des touffes (m)
const MAX_LOBES = 12;

const VERT = /* glsl */ `
${WIND_GLSL}
${LIGHT_GLSL}
${NOISE_GLSL}
in vec3 aRoot;     // pied du brin
in vec4 aBlade;    // hauteur (m), direction de penche (rad), courbure, largeur à la base (m)
in vec2 aUV;       // côté (-1 / +1), position le long du brin (0 pied, 1 pointe)
in vec2 aTuft;     // tirage de la touffe (ton), tirage du brin
uniform vec4 uCrown[${MAX_LOBES}];  // aplomb de la couronne (partagé avec le sol)
uniform int uLobeCount;
out float vT;
out float vCov;
out float vTip;
out vec2 vDir;
out vec3 vRoot;
// vent au pied du brin : même formule que la prairie du sol (brise en vagues, rafale souris)
vec3 sway(vec3 root, out float amount) {
  vec2 q = root.xz;
  vec3 p3 = vec3(q.x, 0.3, q.y);
  float gust = gustAt(p3);
  vec3 gd;
  float e = min(mouseGust(p3, gd), 2.0);
  float along = dot(q, uBreezeDir);
  float wave = sin(along * 1.25 - uTime * 1.7 + vnoise(q * 0.35) * 5.0);
  amount = ((gust - 0.65) * 0.5 + wave * 0.32) * clamp(uBreeze / 0.35, 0.0, 2.5) + e * 0.35;
  amount *= smoothstep(0.7, 1.6, length(q)); // au pied du tronc, l'herbe abritée ne bouge pas
  vec2 dir = uBreezeDir * amount + gd.xz * e * 0.5;
  return vec3(dir.x, 0.0, dir.y);
}
vec3 bladePoint(float t, vec3 root, vec3 lean, vec3 wind, float h) {
  // le brin monte, penche selon sa courbure, et le vent le couche d'autant plus qu'on monte
  vec3 p = root + vec3(0.0, h * t, 0.0) + lean * (t * t * h) + wind * (t * t * h * 0.45);
  p.y -= 0.25 * dot(wind.xz, wind.xz) * t * t * h;
  return p;
}
void main() {
  // sous la couronne (ombre, tapis de pétales), l'herbe reste rase : le tapis n'est pas haché par les brins
  float under = 0.0;
  for (int i = 0; i < ${MAX_LOBES}; i++) {
    if (i >= uLobeCount) break;
    vec4 C = uCrown[i];
    under = max(under, 1.0 - smoothstep(0.5, 1.2, length(aRoot.xz - C.xy) / C.z));
  }
  // au-delà de ~12 m de la caméra, un brin ne ferait plus qu'une case ou deux et hésiterait entre trait et
  // herbe rase : il s'efface, et le semis lointain du sol (ground.js) prend le relais
  float dCam = distance(aRoot, cameraPosition);
  float h = aBlade.x * (1.0 - 0.75 * under) * (1.0 - smoothstep(11.0, 16.5, dCam));
  vT = aUV.y;
  vRoot = aRoot;
  vTip = aTuft.x;
  float amt;
  vec3 wind = sway(aRoot, amt);
  vec3 lean = vec3(cos(aBlade.y), 0.0, sin(aBlade.y)) * aBlade.z;
  vec3 c = bladePoint(aUV.y, aRoot, lean, wind, h);
  vec3 c2 = bladePoint(min(1.0, aUV.y + 0.05), aRoot, lean, wind, h);
  vec3 c1 = bladePoint(max(0.0, aUV.y - 0.05), aRoot, lean, wind, h);
  vec3 axis = c2 - c1;
  axis = dot(axis, axis) > 1e-10 ? normalize(axis) : vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(cameraPosition - c);
  vec3 side = cross(axis, V);
  side = dot(side, side) > 1e-8 ? normalize(side) : vec3(1.0, 0.0, 0.0);
  // largeur : effilée vers la pointe, jamais moins d'un sous-échantillon (le brin ne clignote pas,
  // sa couverture baisse d'autant)
  float w = aBlade.w * (1.0 - 0.6 * aUV.y);
  float minW = 1.0 * uPixelWorld * distance(c, cameraPosition); // au moins un sous-échantillon entier
  float ww = max(w, minW);
  vCov = h < 0.015 ? 0.0 : w / ww; // brin effacé : rien du tout (pas un point au pied)
  vec3 pos = c + side * (aUV.x * 0.5 * ww);
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 p0 = vp * vec4(c, 1.0), p1 = vp * vec4(c + axis * 0.05, 1.0);
  vec2 sd = (p1.xy / p1.w - p0.xy / p0.w) * uViewport;
  vDir = dot(sd, sd) > 1e-10 ? sd : vec2(0.0, 1.0);
  gl_Position = vp * vec4(pos, 1.0);
}`;

const FRAG = /* glsl */ `
${LIGHT_GLSL}
${NOISE_GLSL}
uniform vec4 uLobes[${MAX_LOBES}];  // ombre projetée de la couronne (partagée avec le sol)
uniform int uLobeCount;
uniform float uGrassGain;
uniform float uSkyLight;
in float vT;
in float vCov;
in float vTip;
in vec2 vDir;
in vec3 vRoot;
void main() {
  if (vCov <= 0.0) discard;
  vec2 q = vRoot.xz;
  float light = (uAmbient + uKey * max(uLightDir.y, 0.0)) / 1.02;
  float sh = 0.0;
  for (int i = 0; i < ${MAX_LOBES}; i++) {
    if (i >= uLobeCount) break;
    vec4 L = uLobes[i];
    sh = max(sh, (1.0 - smoothstep(0.35, 1.05, length(q - L.xy) / L.z)) * L.w);
  }
  // le pied du brin plus sombre (dans la touffe), la pointe plus claire
  float I = (0.62 + 0.45 * vT) * light * uGrassGain * (1.0 - 0.5 * sh);
  I *= mix(0.6, 1.0, smoothstep(0.2, 0.9, length(q)));
  // pointe ocre seulement sur le dernier quart, et pas sur toutes les touffes
  float tone = smoothstep(0.72, 0.95, vT) * smoothstep(0.35, 0.75, vTip);
  float aer = 0.3 * smoothstep(8.0, 30.0, distance(vec3(q.x, 0.0, q.y), cameraPosition));
  float pat = smoothstep(0.3, 0.7, vnoise(q * 3.0 + vT * 2.0));
  asciiExtra(vDir, 1.0, pat, aer);
  asciiOut(I, tone, vec4(0.0, 0.0, 1.0, 0.0), vCov);
}`;

// bruit de valeur CPU (zones fournies / clairsemées)
function valueNoise(rngSeed) {
  const h = (x, y) => {
    let n = (x * 374761393 + y * 668265263 + rngSeed * 2246822519) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/** Herbe en brins. groundUniforms : ceux du sol (ombre de la couronne, luminosité, lumière du ciel). */
export function createGrass(U, groundUniforms) {
  const rng = createRng('sakura/grass');
  const lush = valueNoise(21);
  const root = [], blade = [], uv = [], tuft = [], idx = [];
  let v = 0;
  for (let gx = -RMAX; gx < RMAX; gx += CELL) {
    for (let gz = -RMAX; gz < RMAX; gz += CELL) {
      const x = gx + rng.range(0.1, 0.9) * CELL, z = gz + rng.range(0.1, 0.9) * CELL;
      const r = Math.hypot(x, z);
      // zones fournies / clairsemées, et de moins en moins de touffes au loin (le semis du sol prend le relais)
      const presence = (0.16 + 0.42 * Math.pow(lush(x * 0.16, z * 0.16), 1.5)) * (1 - 0.7 * Math.min(1, Math.max(0, (r - 9) / 13)));
      const roll = rng.next(), big = rng.next(), tone = rng.next();
      if (r < RMIN || r > RMAX || roll > presence) continue;
      // touffe : grande (herbes hautes) ou petite ; plus courte au loin, où le semis du sol prend le relais
      const far = Math.min(1, Math.max(0, (r - 12) / (RMAX - 12)));
      const isBig = big < 0.4;
      const H = (isBig ? rng.range(0.32, 0.55) : rng.range(0.15, 0.3)) * (1 - 0.6 * far);
      const n = isBig ? rng.int(6, 9) : rng.int(4, 6);
      const spread = isBig ? 0.065 : 0.04; // touffe serrée : elle défile d'un bloc, sans trous d'une case entre les brins
      const yaw0 = rng.range(0, Math.PI * 2);
      for (let b = 0; b < n; b++) {
        const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next()) * spread;
        const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
        const h = H * rng.range(0.55, 1.0);
        // les brins s'écartent du cœur de la touffe
        const yaw = Math.atan2(bz - z, bx - x) + rng.range(-0.5, 0.5) + (d < 0.01 ? yaw0 : 0);
        const bend = rng.range(0.1, 0.5);
        const w = rng.range(0.026, 0.04);
        for (const [s, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
          root.push(bx, 0, bz);
          blade.push(h, yaw, bend, w);
          uv.push(s, t);
          tuft.push(tone, b / n);
        }
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        v += 4;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(root, 3)); // non utilisée : le vertex calcule tout
  geo.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 3));
  geo.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 4));
  geo.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aTuft', new THREE.Float32BufferAttribute(tuft, 2));
  geo.setIndex(idx);
  const uniforms = { ...U, uLobes: groundUniforms.uLobes, uCrown: groundUniforms.uCrown, uLobeCount: groundUniforms.uLobeCount, uGrassGain: groundUniforms.uGrassGain, uSkyLight: groundUniforms.uSkyLight };
  const mesh = new THREE.Mesh(geo, asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  mesh.userData.blades = v / 4;
  return { mesh };
}
