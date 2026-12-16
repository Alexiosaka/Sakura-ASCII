// Fleurs : pompons instanciés (1 draw call), groupés en grappes autour des rameaux.
// Ils suivent exactement la flexion de leur point d'attache (même fonction branchDisp).
// Modelé : chaque pompon est éclairé comme un morceau de sa GRAPPE (boule d'environ 30 cm),
// pas comme une petite sphère isolée : l'intensité varie doucement à l'échelle de la grappe
// (dense côté soleil, légère côté ombre) et s'éteint sur son pourtour, ce qui sépare les grappes
// par des creux sombres où l'on devine les branches.
import * as THREE from 'three';
import { asciiShaderMaterial } from '../../ascii/AsciiRenderer.js';
import { WIND_GLSL, LIGHT_GLSL, NOISE_GLSL } from '../wind.js';
import { createRng } from '../rng.js';
import { crownDepth, lobeRadius } from './generator.js';

const VERT = /* glsl */ `
${WIND_GLSL}
${LIGHT_GLSL}
uniform float uBloomGrow;
uniform float uBloomScale;
uniform float uBudness;
uniform float uThin;
in vec3 aAnchor;
in vec3 aOff;
in vec4 aP;  // taille, naissance, ton, occlusion
in vec4 aW;  // longueur depuis la racine, rayon de flexion, phase, graine
in vec3 aCN; // normale de la couronne au point d'attache (modelé d'ensemble)
in float aT0; // instant d'éclosion au clic (très négatif pour les fleurs d'origine)
in vec4 aCC;  // centre de la grappe (repos), rayon de la grappe
out vec3 vN;
out vec3 vC;
out vec3 vNf;
out vec3 vW;
out vec3 vRest;
out float vCov;
out float vTone;
out float vAO;
out float vFlash;
void main() {
  float appear = smoothstep(aP.y, aP.y + 0.08, uBloomGrow) * smoothstep(aT0, aT0 + 0.8, uTime);
  // bourgeon : petit et serré ; pleine floraison : gros pompon
  // cycle : les grappes apparaissent / fondent dans un ordre aléatoire fixe (graine de l'instance)
  float order = fract(aW.w * 7.31);
  float keep = smoothstep(uThin * 1.1 - 0.1, uThin * 1.1, order);
  // fleurs écloses au clic : hors cycle, elles durent ~20 s puis se fanent
  if (aT0 > -1000.0) keep = 1.0 - smoothstep(aT0 + 20.0, aT0 + 26.0, uTime);
  float bud = aT0 > -1000.0 ? 0.0 : uBudness;
  float sc = aP.x * appear * keep * uBloomScale * mix(1.0, 0.45, bud);
  vec3 anchor = aAnchor + branchDisp(aAnchor, aW.x, aW.y, aW.z);
  vec3 c = anchor + aOff * mix(0.35, 1.0, appear) * mix(1.0, 0.6, bud);
  float minR = 0.5 * uPixelWorld * distance(c, cameraPosition);
  float rr = sc > 0.0 ? max(sc, minR) : 0.0;
  vCov = sc > 0.0 ? sc / rr : 0.0;
  vec3 w = c + normal * rr;
  vW = w;
  // position au repos (sans vent) : le motif reste collé à la fleur quand elle bouge
  vRest = aAnchor + aOff + normal * rr;
  vN = normalize(aCN);
  vNf = normal; // normale de la fleur elle-même (session 7 bis : modelé à l'échelle des fleurs)
  // direction depuis le centre de la grappe (au repos) + un soupçon de la normale du pompon
  vec3 rel = (aAnchor + aOff) - aCC.xyz;
  vC = normalize(rel / max(aCC.w, 0.05) + normal * 0.25 + aCN * 0.15);
  vTone = clamp(aP.z + bud * 0.8, 0.0, 1.0);
  vAO = aP.w;
  // éclat bref à l'éclosion au clic
  vFlash = aT0 > -1000.0 && uTime >= aT0 ? exp(-(uTime - aT0) / 0.65) * (1.0 - exp(-(uTime - aT0) / 0.06)) : 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const FRAG = /* glsl */ `
${LIGHT_GLSL}
${NOISE_GLSL}
in vec3 vRest;
in vec3 vN;
in vec3 vC;
in vec3 vNf;
in vec3 vW;
in float vCov;
in float vTone;
in float vAO;
in float vFlash;
void main() {
  if (vCov <= 0.0) discard;
  vec3 V = normalize(cameraPosition - vW);
  // normale : la fleur elle-même, sa grappe et la forme d'ensemble de la couronne (session 7 bis : la grappe seule
  // modelait chaque grappe en boule lisse, « barbe à papa » ; la part de la fleur donne un relief de fleurs)
  vec3 n = normalize(vNf * 0.4 + vC * 0.4 + vN * 0.2);
  float wrap = dot(n, uLightDir) * 0.5 + 0.5;
  // la nuit, les fleurs baissent moins que le bois : le rose reste l'élément le plus lumineux
  float keyN = clamp(uKey / 0.76, 0.0, 1.2);
  float I = (0.32 + 0.7 * pow(max(wrap, 0.0), 1.3)) * mix(0.6, 1.0, keyN) + fillRim(n, V, 0.16, 0.06, 0.34);
  // pourtour de la grappe : plus léger, il la détache de ses voisines
  float facing = dot(normalize(vC), V);
  I *= mix(0.55, 1.0, smoothstep(-0.2, 0.55, facing));
  // transmission : quand la lumière vient de derrière (contre-jour), les pétales s'éclairent par
  // transparence, surtout au pourtour des grappes (au couchant, le liseré doré de la couronne)
  float trans = pow(max(dot(-V, uLightDir), 0.0), 2.0) * mix(1.0, 0.45, smoothstep(0.0, 0.8, facing));
  I += 0.32 * trans * keyN;
  I *= vAO;
  I *= 1.0 + 0.6 * vFlash;
  // grain des pétales : léger, ancré sur la fleur (aucun scintillement), il nuance la grappe
  vec2 q = vec2(dot(vRest, vec3(0.8, 0.35, 0.5)), dot(vRest, vec3(-0.45, 0.85, 0.3)));
  float grain = vnoise(q / 0.09 + 5.7);
  // session 7 bis : grain à l'échelle des fleurs bien plus marqué (la grappe lisse donnait des « boules ») : fleurs
  // claires et creux entre elles, ancrés sur la fleur au repos (aucun scintillement)
  float floret = vnoise(q / 0.045 + 2.1);
  // chaque fleur se détache de ses voisines : cœur éclairé, pourtour plus sombre (session 7 ter)
  I *= mix(0.62, 1.06, smoothstep(0.05, 0.75, dot(normalize(vNf), V)));
  I *= 0.82 + 0.2 * grain + 0.3 * smoothstep(0.25, 0.85, floret) - 0.08;
  asciiExtra(vec2(1.0, 0.0), 0.0, smoothstep(0.3, 0.7, vnoise(q / 0.1 + 1.3)), 0.0);
  asciiOutX(I, vTone, vec4(1.0, 0.0, 0.0, 0.0), vec4(0.0), vCov, vFlash);
}`;

/** Normale de la couronne : gradient du lobe dont le point est le plus proche de la surface. */
function crownNormal(p, lobes) {
  let best = null, bestD = Infinity;
  for (const l of lobes) {
    const d = Math.abs(lobeRadius(p, l) - 1);
    if (d < bestD) { bestD = d; best = l; }
  }
  const dx = p[0] - best.c[0], dy = p[1] - best.c[1], dz = p[2] - best.c[2];
  const cy = Math.cos(best.yaw), sy = Math.sin(best.yaw);
  const lx = (dx * cy + dz * sy) / best.r[0] ** 2, ly = dy / best.r[1] ** 2, lz = (-dx * sy + dz * cy) / best.r[2] ** 2;
  const n = [lx * cy - lz * sy, ly, lx * sy + lz * cy];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

/** Place les pompons : grappes en bout de rameau, quelques-uns le long des branches fines. */
export function layoutBlossoms(tree, density, seed) {
  const rng = createRng(`${seed}/blossoms`);
  const { nodes, lobes } = tree;
  const out = [];
  const push = (anchorId, off, scale, tone) => {
    const a = nodes[anchorId];
    const p = [a.p[0] + off[0], a.p[1] + off[1], a.p[2] + off[2]];
    const depth = crownDepth(p, lobes);
    out.push({
      anchor: anchorId, off, scale, tone,
      ao: 1 - 0.5 * Math.pow(depth, 1.1),
      cn: crownNormal(p, lobes),
      birth: Math.min(1, a.birth * 0.85 + rng.next() * 0.15),
      seed: rng.next(),
    });
  };
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.r > 0.03 || n.kind < 2) continue;
    const leaf = n.children.length === 0;
    let k;
    // grappes en bout de rameau ; peu de fleurs isolées le long des branches (elles brouilleraient les grappes)
    if (leaf) k = rng.range(3, 6) * density;
    else if (n.r < 0.016) k = rng.next() < 0.35 ? rng.range(0.5, 1.6) * density : 0;
    else k = rng.next() < 0.12 ? density : 0;
    k = Math.floor(k + rng.next());
    // session 7 bis : en bout de rameau, 2 ou 3 bouquets décalés (pas une boule autour de la pointe), fleurs un peu
    // plus petites : la grappe devient irrégulière, ajourée, et on lit des fleurs (autant de fleurs qu'avant : × 1,5
    // faisait tomber le couchant à 30 i/s en 1080p sur l'UHD 630)
    const bunches = leaf ? 2 + (rng.next() < 0.5 ? 1 : 0) : 1;
    const centers = [];
    for (let b = 0; b < bunches; b++) {
      const u = rng.unit(), d = leaf ? rng.range(0.05, 0.2) : 0.03;
      centers.push([u[0] * d, u[1] * d * 0.6 - 0.02 * b, u[2] * d]);
    }
    for (let j = 0; j < k; j++) {
      const c = centers[j % bunches];
      const u = rng.unit();
      const rad = rng.range(0.015, leaf ? 0.075 : 0.06);
      const off = [c[0] + u[0] * rad, c[1] + u[1] * rad * 0.7 + 0.02, c[2] + u[2] * rad];
      push(i, off, rng.range(0.045, 0.095), Math.pow(rng.next(), 2.5) * 0.7);
    }
  }
  clump(out, nodes);
  return out;
}

const CLUMP_R = 0.2; // (0,3 avant la session 7 bis : grandes boules lisses)
/** Regroupe les pompons en grappes (boules d'environ CLUMP_R) : centre et rayon de chaque grappe. */
function clump(list, nodes) {
  const cell = CLUMP_R, grid = new Map();
  const groups = [];
  for (const b of list) {
    const a = nodes[b.anchor].p;
    const p = [a[0] + b.off[0], a[1] + b.off[1], a[2] + b.off[2]];
    b.pos = p;
    let best = null, bestD = CLUMP_R * CLUMP_R;
    const ix = Math.floor(p[0] / cell), iy = Math.floor(p[1] / cell), iz = Math.floor(p[2] / cell);
    for (let x = ix - 1; x <= ix + 1; x++) for (let y = iy - 1; y <= iy + 1; y++) for (let z = iz - 1; z <= iz + 1; z++) {
      for (const g of grid.get(x + ',' + y + ',' + z) || []) {
        const d = (g.seed[0] - p[0]) ** 2 + (g.seed[1] - p[1]) ** 2 + (g.seed[2] - p[2]) ** 2;
        if (d < bestD) { bestD = d; best = g; }
      }
    }
    if (!best) {
      best = { seed: p, sum: [0, 0, 0], members: [] };
      groups.push(best);
      const k = ix + ',' + iy + ',' + iz;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(best);
    }
    best.members.push(b);
    best.sum[0] += p[0]; best.sum[1] += p[1]; best.sum[2] += p[2];
  }
  for (const g of groups) {
    const m = g.members.length;
    const c = [g.sum[0] / m, g.sum[1] / m, g.sum[2] / m];
    let r = 0;
    for (const b of g.members) r = Math.max(r, Math.hypot(b.pos[0] - c[0], b.pos[1] - c[1], b.pos[2] - c[2]) + b.scale);
    for (const b of g.members) { b.cc = c; b.cr = Math.max(0.12, r); }
  }
}

const BONUS = 480; // réserve d'instances pour les éclosions au clic

export function buildBlossoms(tree, U, density, seed) {
  const list = layoutBlossoms(tree, density, seed);
  const base = new THREE.IcosahedronGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('normal', base.getAttribute('normal'));
  const n = list.length, total = n + BONUS;
  const aAnchor = new Float32Array(total * 3), aOff = new Float32Array(total * 3), aCN = new Float32Array(total * 3);
  const aP = new Float32Array(total * 4), aW = new Float32Array(total * 4), aT0 = new Float32Array(total).fill(-1e4);
  const aCC = new Float32Array(total * 4);
  list.forEach((b, i) => {
    const a = tree.nodes[b.anchor];
    aAnchor.set(a.p, i * 3);
    aOff.set(b.off, i * 3);
    aCN.set(b.cn, i * 3);
    aP.set([b.scale, b.birth, b.tone, b.ao], i * 4);
    aW.set([a.path, a.r, ((b.anchor * 0.618034) % 1), b.seed], i * 4);
    aCC.set([b.cc[0], b.cc[1], b.cc[2], b.cr], i * 4);
  });
  const attrs = {
    aAnchor: new THREE.InstancedBufferAttribute(aAnchor, 3),
    aOff: new THREE.InstancedBufferAttribute(aOff, 3),
    aP: new THREE.InstancedBufferAttribute(aP, 4),
    aW: new THREE.InstancedBufferAttribute(aW, 4),
    aCN: new THREE.InstancedBufferAttribute(aCN, 3),
    aT0: new THREE.InstancedBufferAttribute(aT0, 1),
    aCC: new THREE.InstancedBufferAttribute(aCC, 4),
  };
  for (const [k, a] of Object.entries(attrs)) geo.setAttribute(k, a);
  geo.instanceCount = n;
  const mat = asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.list = list;

  // éclosion au clic : quelques grappes autour des nœuds donnés, qui s'ouvrent en 0,8 s
  const rng = createRng(`${seed}/bonus`);
  let next = 0;
  mesh.userData.bloomAt = (nodeIds, now, count = 40) => {
    if (!nodeIds.length) return 0;
    // une grosse grappe ronde, avec un bref éclat de halo à l'ouverture
    const c = [0, 0, 0];
    for (const id of nodeIds) { const p = tree.nodes[id].p; c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
    c[0] /= nodeIds.length; c[1] = c[1] / nodeIds.length + 0.05; c[2] /= nodeIds.length;
    for (let k = 0; k < count; k++) {
      const id = nodeIds[(rng.next() * nodeIds.length) | 0];
      const a = tree.nodes[id];
      const i = n + (next++ % BONUS);
      const u = rng.unit(), rad = rng.range(0.04, 0.26);
      aAnchor.set(a.p, i * 3);
      aOff.set([u[0] * rad, u[1] * rad * 0.8 + 0.03, u[2] * rad], i * 3);
      aCN.set([u[0] * 0.5, 0.7, u[2] * 0.5], i * 3);
      aP.set([rng.range(0.06, 0.105), 0, Math.pow(rng.next(), 2) * 0.4, 1], i * 4);
      aW.set([a.path, a.r, ((id * 0.618034) % 1), rng.next()], i * 4);
      aCC.set([c[0], c[1], c[2], 0.34], i * 4);
      aT0[i] = now + k * 0.012;
    }
    geo.instanceCount = n + Math.min(next, BONUS);
    for (const a of Object.values(attrs)) a.needsUpdate = true;
    return count;
  };
  return mesh;
}
