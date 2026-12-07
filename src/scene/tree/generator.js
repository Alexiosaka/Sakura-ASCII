// Générateur procédural de cerisier, indépendant de three.js (testable sous Node).
//
// 1. Tronc court et penché, sinueux.
// 2. 2 à 4 charpentières qui partent bas et s'écartent : la silhouette en parasol du sakura.
// 3. Couronne = union de lobes ellipsoïdes asymétriques (dont un lobe tombant d'un côté).
// 4. Colonisation d'espace : les branches poussent vers des points d'attraction semés dans les lobes.
// 5. Rameaux courts aux extrémités, lissage, rayons par modèle des tuyaux, bourrelets et nœuds.
//
// C'est un générateur (function*) : on peut l'exécuter par tranches de quelques ms par image.

import { createRng } from '../rng.js';

export const KIND = { TRUNK: 0, SCAFFOLD: 1, BRANCH: 2, TWIG: 3 };
const TAU = Math.PI * 2;

const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dist2 = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y + z * z; };

class SpatialHash {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(ix, iy, iz) { return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512); }
  insert(id, p) {
    const k = this.key(Math.floor(p[0] / this.cell), Math.floor(p[1] / this.cell), Math.floor(p[2] / this.cell));
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = []));
    b.push(id);
  }
  /** appelle fn(id) pour chaque élément des cases voisines */
  around(p, fn) {
    const c = this.cell;
    const ix = Math.floor(p[0] / c), iy = Math.floor(p[1] / c), iz = Math.floor(p[2] / c);
    for (let x = ix - 1; x <= ix + 1; x++)
      for (let y = iy - 1; y <= iy + 1; y++)
        for (let z = iz - 1; z <= iz + 1; z++) {
          const b = this.map.get(this.key(x, y, z));
          if (b) for (let i = 0; i < b.length; i++) fn(b[i]);
        }
  }
}

/** Position normalisée d'un point dans un lobe (0 = centre, 1 = surface). */
export function lobeRadius(p, l) {
  const dx = p[0] - l.c[0], dy = p[1] - l.c[1], dz = p[2] - l.c[2];
  const cy = Math.cos(l.yaw), sy = Math.sin(l.yaw);
  const lx = dx * cy + dz * sy, lz = -dx * sy + dz * cy;
  return Math.sqrt((lx / l.r[0]) ** 2 + (dy / l.r[1]) ** 2 + (lz / l.r[2]) ** 2);
}

/** Rayon d'un lobe dans la direction unitaire u (monde). */
function radiusAlong(l, u) {
  const cy = Math.cos(l.yaw), sy = Math.sin(l.yaw);
  const lx = u[0] * cy + u[2] * sy, lz = -u[0] * sy + u[2] * cy;
  return 1 / Math.sqrt((lx / l.r[0]) ** 2 + (u[1] / l.r[1]) ** 2 + (lz / l.r[2]) ** 2);
}

/** Écart entre les surfaces de deux lobes le long de la ligne des centres (négatif = chevauchement). */
function lobeGap(a, b) {
  const d = sub3(b.c, a.c);
  const len = len3(d) || 1e-6;
  const u = mul3(d, 1 / len);
  const ra = radiusAlong(a, u), rb = radiusAlong(b, mul3(u, -1));
  return { gap: len - ra - rb, u, ra, rb, len };
}

const OVERLAP = 0.4; // chevauchement minimal, en fraction du plus petit rayon

export function connectLobes(lobes, rng) {
  for (let guard = 0; guard < 8; guard++) {
    // composantes connexes (union-find)
    const parent = lobes.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < lobes.length; i++)
      for (let j = i + 1; j < lobes.length; j++) {
        const g = lobeGap(lobes[i], lobes[j]);
        if (g.gap < -OVERLAP * Math.min(g.ra, g.rb)) parent[find(i)] = find(j);
      }
    const root0 = find(0);
    let best = null;
    for (let i = 0; i < lobes.length; i++) {
      if (find(i) !== root0) continue;
      for (let j = 0; j < lobes.length; j++) {
        if (find(j) === root0) continue;
        const g = lobeGap(lobes[i], lobes[j]);
        if (!best || g.gap < best.g.gap) best = { i, j, g };
      }
    }
    if (!best) return;
    const a = lobes[best.i], b = lobes[best.j];
    const { gap, u, ra, rb } = best.g;
    const minR = Math.min(ra, rb);
    const c = add3(a.c, mul3(u, ra + gap / 2));
    const rh = Math.max(0.75, gap / 2 + (OVERLAP + 0.25) * minR);
    lobes.push({
      c,
      r: [rh * rng.range(0.95, 1.1), Math.min(a.r[1], b.r[1]) * rng.range(0.8, 0.95), rh * rng.range(0.95, 1.1)],
      yaw: Math.atan2(u[2], u[0]),
      bridge: true,
    });
  }
}

/** 0 = hors couronne / en surface, 1 = au cœur d'un lobe */
export function crownDepth(p, lobes) {
  let d = 0;
  for (const l of lobes) d = Math.max(d, 1 - lobeRadius(p, l));
  return Math.max(0, Math.min(1, d));
}

export function* generateTree(seed, opts = {}) {
  const rng = createRng(`${seed}/tree`);
  const nodes = [];
  const addNode = (p, parent, kind) => {
    nodes.push({ p, parent, kind, children: [], r: 0, path: 0, birth: 0, ao: 1 });
    const id = nodes.length - 1;
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };
  const STEP = 0.11;

  // ---- 1. tronc ---------------------------------------------------------
  const trunkH = rng.range(1.35, 2.1);
  const leanAz = rng.range(0, TAU), leanAmt = rng.range(0.12, 0.3);
  const ph = [rng.range(0, TAU), rng.range(0, TAU)];
  let pos = [0, 0, 0];
  let cur = addNode(pos, -1, KIND.TRUNK);
  const trunk = [cur];
  while (pos[1] < trunkH) {
    const t = pos[1];
    const d = norm3([
      Math.cos(leanAz) * leanAmt + 0.24 * Math.sin(t * 3.3 + ph[0]),
      1,
      Math.sin(leanAz) * leanAmt + 0.24 * Math.sin(t * 2.6 + ph[1]),
    ]);
    pos = add3(pos, mul3(d, STEP));
    cur = addNode(pos, cur, KIND.TRUNK);
    trunk.push(cur);
  }
  const top = nodes[trunk[trunk.length - 1]].p;

  // ---- 2. charpentières -----------------------------------------------------
  const nScaf = rng.pick([2, 3, 3, 3, 4, 4]);
  const baseAz = rng.range(0, TAU);
  const scaffolds = [];
  for (let i = 0; i < nScaf; i++) {
    const az = baseAz + (i * TAU) / nScaf + rng.range(-0.55, 0.55);
    const low = i > 0 && rng.next() < 0.45;
    let parent = low ? trunk[Math.max(3, trunk.length - 1 - rng.int(2, 4))] : trunk[trunk.length - 1];
    const tilt0 = rng.range(0.45, 0.95); // depuis la verticale
    const length = rng.range(1.3, 2.3) * (i === 0 ? 1.2 : 1);
    let p = nodes[parent].p.slice();
    let travelled = 0, kAz = 0, kTilt = 0;
    while (travelled < length) {
      const f = travelled / length;
      if (rng.next() < 0.3) { kAz = rng.range(-0.45, 0.45); kTilt = rng.range(-0.25, 0.3); }
      const tilt = Math.min(1.45, tilt0 + f * 0.5 + kTilt);
      const a = az + kAz * 0.6;
      const d = [Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)];
      p = add3(p, mul3(d, STEP));
      parent = addNode(p, parent, KIND.SCAFFOLD);
      travelled += STEP;
      kAz *= 0.6; kTilt *= 0.6;
    }
    scaffolds.push({ tip: parent, az, p });
  }

  // ---- 3. lobes de la couronne ---------------------------------------------
  const lobes = [];
  for (const s of scaffolds) {
    const out = [Math.cos(s.az), 0, Math.sin(s.az)];
    lobes.push({
      c: add3(s.p, add3(mul3(out, rng.range(0.15, 0.65)), [0, rng.range(0.35, 1.25), 0])),
      r: [rng.range(1.0, 1.65), rng.range(0.75, 1.1), rng.range(1.0, 1.65)],
      yaw: rng.range(0, TAU),
    });
  }
  // dôme central, décalé : donne le sommet arrondi de la couronne
  {
    const az = rng.range(0, TAU), d = rng.range(0.2, 0.9);
    lobes.push({
      c: [top[0] + Math.cos(az) * d, top[1] + rng.range(1.7, 2.3), top[2] + Math.sin(az) * d],
      r: [rng.range(1.2, 1.6), rng.range(0.85, 1.15), rng.range(1.2, 1.6)],
      yaw: rng.range(0, TAU),
    });
  }
  const extra = rng.int(0, 2);
  for (let i = 0; i < extra; i++) {
    const az = rng.range(0, TAU), d = rng.range(0.3, 1.7);
    lobes.push({
      c: [top[0] + Math.cos(az) * d, top[1] + rng.range(1.3, 2.2), top[2] + Math.sin(az) * d],
      r: [rng.range(0.9, 1.4), rng.range(0.6, 0.9), rng.range(0.9, 1.4)],
      yaw: rng.range(0, TAU),
    });
  }
  if (rng.next() < 0.65) {
    // lobe tombant d'un côté : casse la symétrie de la silhouette, sans descendre trop bas
    // (sous la fourche, une masse de fleurs se lirait comme détachée de l'arbre)
    const az = rng.range(0, TAU), d = rng.range(2.0, 2.8);
    lobes.push({
      c: [top[0] + Math.cos(az) * d, top[1] + rng.range(0.45, 0.8), top[2] + Math.sin(az) * d],
      r: [rng.range(0.9, 1.3), rng.range(0.5, 0.7), rng.range(0.9, 1.3)],
      yaw: rng.range(0, TAU),
    });
  }

  // ---- 3b. couronne d'un seul tenant : chaque lobe doit chevaucher franchement un voisin,
  //          sinon on ajoute un lobe de liaison entre les deux masses les plus proches
  connectLobes(lobes, rng);

  // ---- 4. points d'attraction ---------------------------------------------
  const N = opts.points ?? 1500;
  const vols = lobes.map((l) => l.r[0] * l.r[1] * l.r[2]);
  const volSum = vols.reduce((a, b) => a + b, 0);
  const pts = [];
  for (let tries = 0; pts.length < N && tries < N * 30; tries++) {
    let u = rng.next() * volSum, li = 0;
    while (u > vols[li] && li < lobes.length - 1) u -= vols[li++];
    const l = lobes[li];
    const dir = rng.unit();
    const rr = Math.pow(rng.next(), 0.28); // biais vers la surface : fleurs en périphérie
    if (dir[1] * rr < -0.4) continue; // dessous de lobe aplati : on voit les branches sous la couronne
    const lx = dir[0] * rr * l.r[0], ly = dir[1] * rr * l.r[1], lz = dir[2] * rr * l.r[2];
    const cy = Math.cos(l.yaw), sy = Math.sin(l.yaw);
    const p = [l.c[0] + lx * cy - lz * sy, l.c[1] + ly, l.c[2] + lx * sy + lz * cy];
    if (p[1] < top[1] + 0.1) continue; // rien sous la fourche
    if (Math.hypot(p[0] - top[0], p[2] - top[2]) < 0.2 && p[1] < top[1] + 0.4) continue;
    pts.push(p);
  }
  yield 'points';

  // ---- 5. colonisation d'espace --------------------------------------------
  const DI = 1.05, DK = 0.24, D = 0.12;
  const DI2 = DI * DI, DK2 = DK * DK;
  const alive = new Uint8Array(pts.length).fill(1);
  const nearest = new Int32Array(pts.length).fill(-1);
  const nearD2 = new Float64Array(pts.length).fill(Infinity);
  const ptGrid = new SpatialHash(DI);
  pts.forEach((p, i) => ptGrid.insert(i, p));

  const offer = (id) => {
    const np = nodes[id].p;
    ptGrid.around(np, (pi) => {
      if (!alive[pi]) return;
      const d2 = dist2(pts[pi], np);
      if (d2 < DK2) { alive[pi] = 0; return; }
      if (d2 < DI2 && d2 < nearD2[pi]) { nearD2[pi] = d2; nearest[pi] = id; }
    });
  };
  for (let i = 0; i < nodes.length; i++) if (nodes[i].p[1] > trunkH * 0.75) offer(i);

  for (let it = 0; it < 300; it++) {
    const acc = new Map();
    for (let pi = 0; pi < pts.length; pi++) {
      if (!alive[pi] || nearest[pi] < 0) continue;
      const id = nearest[pi];
      const n = nodes[id].p;
      const d = norm3(sub3(pts[pi], n));
      let a = acc.get(id);
      if (!a) acc.set(id, (a = [0, 0, 0, 0]));
      a[0] += d[0]; a[1] += d[1]; a[2] += d[2]; a[3]++;
    }
    if (acc.size === 0) break;
    const fresh = [];
    for (const [id, a] of acc) {
      const node = nodes[id];
      if (len3(a) < 0.05 * a[3]) continue; // tiré dans des sens opposés : on attend
      let d = norm3(a);
      const radial = [node.p[0], 0, node.p[2]];
      const rl = len3(radial);
      const outward = rl > 0.05 ? mul3(radial, 1 / rl) : [0, 0, 0];
      d = norm3(add3(d, add3(add3(mul3(outward, 0.1), [0, -0.06, 0]), [rng.gauss() * 0.13, rng.gauss() * 0.13, rng.gauss() * 0.13])));
      const np = add3(node.p, mul3(d, D));
      if (node.children.some((ci) => dist2(nodes[ci].p, np) < (D * 0.5) ** 2)) continue;
      fresh.push(addNode(np, id, KIND.BRANCH));
    }
    if (!fresh.length) break;
    for (const id of fresh) offer(id);
    if (it % 4 === 3) yield it;
  }
  yield 'colonized';

  // ---- 6. rameaux courts en bout de branche ---------------------------------
  const leaves = [];
  for (let i = 0; i < nodes.length; i++) if (nodes[i].children.length === 0 && nodes[i].kind === KIND.BRANCH) leaves.push(i);
  for (const leaf of leaves) {
    const parent = nodes[leaf].parent;
    const dir = norm3(sub3(nodes[leaf].p, nodes[parent].p));
    const count = rng.next() < 0.55 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      let p = nodes[leaf].p, at = leaf;
      const r = rng.unit();
      let d = norm3(add3(add3(dir, mul3(r, 0.9)), [0, 0.15, 0]));
      const steps = rng.int(1, 3);
      for (let s = 0; s < steps; s++) {
        p = add3(p, mul3(d, 0.08));
        at = addNode(p, at, KIND.TWIG);
        d = norm3(add3(d, [rng.gauss() * 0.25, -0.08, rng.gauss() * 0.25]));
      }
    }
  }

  // ---- 7. lissage des branches (garde un peu de zigzag) ----------------------
  for (let pass = 0; pass < 2; pass++) {
    const np = nodes.map((n) => n.p);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.kind < KIND.BRANCH || n.parent < 0 || n.children.length !== 1) continue;
      const a = nodes[n.parent].p, b = nodes[n.children[0]].p;
      np[i] = [n.p[0] * 0.5 + (a[0] + b[0]) * 0.25, n.p[1] * 0.5 + (a[1] + b[1]) * 0.25, n.p[2] * 0.5 + (a[2] + b[2]) * 0.25];
    }
    nodes.forEach((n, i) => { n.p = np[i]; });
  }

  // ---- 8. rayons (modèle des tuyaux) et modelé du bois -------------------------
  const E = 2.05, R_TIP = 0.009;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (!n.children.length) { n.r = R_TIP; continue; }
    let s = 0;
    for (const c of n.children) s += Math.pow(nodes[c].r, E);
    n.r = Math.pow(s, 1 / E);
  }
  const kp = [rng.range(0, TAU), rng.range(0, TAU)];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    n.path = n.parent >= 0 ? nodes[n.parent].path + Math.sqrt(dist2(n.p, nodes[n.parent].p)) : 0;
  }
  // bourrelets du tronc (2 ou 3), à des hauteurs tirées au sort
  const burls = Array.from({ length: rng.int(2, 3) }, () => [rng.range(0.35, trunkH * 0.9), rng.range(0.06, 0.12), rng.range(0.07, 0.13)]);
  for (const n of nodes) {
    if (n.kind === KIND.TRUNK) {
      const y = n.p[1];
      n.r *= 1 + 0.45 * Math.exp(-y / 0.38) + 0.55 * Math.exp(-y / 0.1); // empattement : le pied s'évase
      for (const [by, bw, ba] of burls) n.r *= 1 + ba * Math.exp(-(((y - by) / bw) ** 2));
    }
    if (n.r > 0.035) n.r *= 1 + 0.11 * Math.sin(n.path * 7.3 + kp[0]) * Math.sin(n.path * 2.9 + kp[1]); // nœuds
    if (n.children.length > 1 && n.r > 0.02) n.r *= 1.1; // bourrelets aux fourches
  }

  // ---- 8b. racines : partent du pied évasé, rampent un peu puis plongent dans le sol -------
  {
    const nRoots = rng.int(4, 6);
    const az0 = rng.range(0, TAU);
    const base = nodes[trunk[0]].r;
    for (let i = 0; i < nRoots; i++) {
      let az = az0 + (i * TAU) / nRoots + rng.range(-0.35, 0.35);
      const from = trunk[rng.int(1, 2)];
      const fp = nodes[from].p;
      const len = rng.range(0.55, 1.05);
      const r0 = base * rng.range(0.42, 0.6);
      const dip = rng.range(0.25, 0.45);
      let prev = from, p = fp.slice(), t = 0;
      const STEPR = 0.08;
      while (t < len) {
        t = Math.min(len, t + STEPR);
        const f = t / len;
        az += rng.gauss() * 0.06;
        // hauteur : légère bosse près du tronc, puis plongée sous le sol
        const y = fp[1] * (1 - f) + 0.04 * Math.sin(Math.PI * Math.min(1, f * 1.6)) - dip * Math.pow(f, 1.8);
        const rad = 0.75 * fp[1] + t * 1.05;
        p = [fp[0] + Math.cos(az) * rad, y, fp[2] + Math.sin(az) * rad];
        const id = addNode(p, prev, KIND.TRUNK);
        const n = nodes[id];
        n.root = true;
        n.r = Math.max(0.012, r0 * Math.pow(1 - f, 1.3) + 0.012 * (1 - f));
        n.path = nodes[prev].path + Math.sqrt(dist2(p, nodes[prev].p));
        prev = id;
      }
    }
  }

  // ---- 9. ordre de naissance, occlusion ----------------------------------------
  let maxPath = 0;
  for (const n of nodes) maxPath = Math.max(maxPath, n.path);
  for (const n of nodes) {
    n.birth = n.path / maxPath;
    const depth = crownDepth(n.p, lobes);
    n.ao = n.kind === KIND.TRUNK ? 0.95 : 1 - 0.5 * Math.pow(depth, 1.2);
    if (n.root) n.birth = 0;
  }

  // ---- 10. chaînes de tubes (l'enfant le plus épais prolonge la chaîne) ------------
  const chains = [];
  const stack = [{ start: 0, from: -1 }];
  while (stack.length) {
    const { start, from } = stack.pop();
    const chain = { from, nodes: [] };
    let c = start;
    for (;;) {
      chain.nodes.push(c);
      const ch = nodes[c].children;
      if (!ch.length) break;
      const sorted = ch.slice().sort((a, b) => nodes[b].r - nodes[a].r || a - b);
      for (let k = 1; k < sorted.length; k++) stack.push({ start: sorted[k], from: c });
      c = sorted[0];
    }
    chains.push(chain);
  }

  const tips = [];
  for (let i = 0; i < nodes.length; i++) if (!nodes[i].children.length) tips.push(i);
  let bbMin = [Infinity, Infinity, Infinity], bbMax = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) for (let k = 0; k < 3; k++) { if (n.root) continue; bbMin[k] = Math.min(bbMin[k], n.p[k]); bbMax[k] = Math.max(bbMax[k], n.p[k]); }

  return { seed: String(seed), nodes, chains, lobes, tips, trunkH, top, maxPath, bbMin, bbMax, attractors: pts.length };
}

/** Exécute le générateur d'un coup (tests, Node). */
export function generateTreeSync(seed, opts) {
  const g = generateTree(seed, opts);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** Empreinte de l'arbre : identique pour une même graine. */
export function treeHash(tree) {
  let h = 2166136261;
  const mix = (v) => { h ^= Math.round(v * 1e4) | 0; h = Math.imul(h, 16777619); };
  for (const n of tree.nodes) { mix(n.p[0]); mix(n.p[1]); mix(n.p[2]); mix(n.r); mix(n.parent); }
  return (h >>> 0).toString(16);
}
