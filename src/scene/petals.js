// Pétales : simulation CPU en tableaux typés (aucune allocation par image), rendu instancié.
//
// Modèle « feuille qui tombe » :
//  - la vitesse relaxe vers (vent local + chute lente) ; la chute est plus rapide de profil ;
//  - une portance oscillante, perpendiculaire au pétale, le fait zigzaguer et spiraler ;
//  - la rotation (culbute) dépend de la vitesse relative à l'air.
// Au sol : posé à plat (glyphes plats . , ~ -), il reste un moment (accumulation), un coup de vent
// peut le relancer, puis il s'efface.
import * as THREE from 'three';
import { asciiShaderMaterial } from '../ascii/AsciiRenderer.js';
import { LIGHT_GLSL, windAt, branchDispJS } from './wind.js';

const AIR = 1, GROUND = 2;
const FALL_SPEED = 0.55;     // m/s, vitesse de chute moyenne
const RELAX = 2.2;           // 1/s, accroche à l'air
const GROUND_LIFE = [25, 55]; // s au sol
const GROUND_SHARE = 0.45;   // part maximale du réservoir posée au sol
const PETAL_LEN = 0.05;      // m (exagéré pour rester lisible en caractères)

const VERT = /* glsl */ `
${LIGHT_GLSL}
in vec4 aPS;   // position, taille
in vec4 aQ;    // orientation (quaternion)
in vec2 aM;    // ton (+2 si posé au sol), opacité (fondu)
out vec3 vN;
out float vI;
out float vTone;
flat out vec2 vDir;
flat out float vFace;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 c = aPS.xyz;
  float dist = distance(c, cameraPosition);
  // taille minimale projetée (en cases), réduite au loin : les pétales lointains restent discrets
  float far = smoothstep(12.0, 30.0, dist);
  float minS = mix(0.6, 0.3, far) * uCellWorld * dist; // ≈ une case de large : un pétale = un caractère
  float s = max(aPS.w, minS) * aM.y;
  vec3 axis = qrot(aQ, vec3(1.0, 0.0, 0.0));
  vec3 nrm = qrot(aQ, vec3(0.0, 1.0, 0.0));
  vec3 w = c + qrot(aQ, position * s);
  // direction de l'axe long à l'écran (pixels de la cible de rendu)
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 a0 = vp * vec4(c, 1.0), a1 = vp * vec4(c + axis * 0.05, 1.0);
  vec2 d = (a1.xy / a1.w - a0.xy / a0.w) * uViewport;
  vDir = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
  vec3 V = normalize(cameraPosition - c);
  vFace = abs(dot(nrm, V));
  vN = nrm;
  // plancher d'intensité : un pétale proche reste lisible, un lointain s'efface
  float lit = 0.45 + 0.45 * abs(dot(nrm, uLightDir)) * (uKey / 0.72);
  bool lying = aM.x > 1.5;
  vI = lying ? mix(0.75, 0.5, far) * aM.y : max(lit, mix(0.8, 0.35, far)) * aM.y;
  vTone = lying ? aM.x - 2.0 : aM.x;
  if (lying) vFace = 2.0; // posé à plat : le rendu ASCII choisit un glyphe plat
  gl_Position = vp * vec4(w, 1.0);
}`;

const FRAG = /* glsl */ `
in vec3 vN;
in float vI;
in float vTone;
flat in vec2 vDir;
flat in float vFace;
void main() {
  if (vI <= 0.01) discard;
  asciiOutOriented(vI, vTone, vec4(1.0, 0.0, 0.0, 0.0), vDir, vFace, 1.0);
}`;

/** Pétale : deux quads en croix (il garde une surface même vu de profil). Axe long = X. */
function petalGeometry() {
  const L = 0.5, W = 0.32, T = 0.12;
  const pos = [
    -L, 0, -W, L, 0, -W, L, 0, W, -L, 0, -W, L, 0, W, -L, 0, W, // plat
    -L, -T, 0, L, -T, 0, L, T, 0, -L, -T, 0, L, T, 0, -L, T, 0, // tranche
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export class Petals {
  constructor(scene, U, max) {
    this.U = U;
    this.max = Math.max(0, max | 0);
    const n = Math.max(1, this.max);
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.q = new Float32Array(n * 4);
    this.w = new Float32Array(n * 3);   // vitesse angulaire
    this.state = new Uint8Array(n);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
    this.size = new Float32Array(n);
    this.tone = new Float32Array(n);
    this.phase = new Float32Array(n);
    this.freq = new Float32Array(n);
    this.free = [];
    for (let i = n - 1; i >= 0; i--) this.free.push(i);
    this.groundCount = 0;
    this.airCount = 0;
    this.carry = 0;
    this.source = null;
    this.rand = mulberry(12345);

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', petalGeometry().getAttribute('position'));
    this.aPS = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aQ = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aM = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPS', this.aPS);
    geo.setAttribute('aQ', this.aQ);
    geo.setAttribute('aM', this.aM);
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.cpuMs = 0;
  }

  /** Source des pétales : liste des fleurs (point d'attache + décalage) et seuil de visibilité. */
  setSource(tree, blossomList) { this.source = { tree, list: blossomList }; }

  clear() {
    this.state.fill(0);
    this.free.length = 0;
    for (let i = this.max - 1; i >= 0; i--) this.free.push(i);
    this.groundCount = this.airCount = 0;
  }

  get count() { return this.airCount + this.groundCount; }

  _alloc() {
    if (this.free.length) return this.free.pop();
    // réservoir plein : on recycle le pétale au sol le plus ancien
    let best = -1, bestAge = -1;
    for (let i = 0; i < this.max; i++) if (this.state[i] === GROUND && this.age[i] > bestAge) { bestAge = this.age[i]; best = i; }
    if (best >= 0) { this.state[best] = 0; this.groundCount--; }
    return best;
  }

  /** Détache `n` pétales de fleurs visibles (thin : seuil du cycle de floraison). */
  emit(n, thin = 0) {
    const src = this.source;
    if (!src || !src.list.length || this.max === 0) return 0;
    const { list, tree } = src;
    const disp = [0, 0, 0];
    let made = 0;
    for (let k = 0; k < n; k++) {
      let b = null;
      for (let t = 0; t < 6; t++) {
        const c = list[(this.rand() * list.length) | 0];
        if (((c.seed * 7.31) % 1) > thin * 1.1) { b = c; break; }
      }
      if (!b) continue;
      const i = this._alloc();
      if (i < 0) return made;
      const a = tree.nodes[b.anchor];
      branchDispJS(this.U, a.p[0], a.p[1], a.p[2], a.path, a.r, (b.anchor * 0.618034) % 1, disp);
      const r = this.rand;
      const o = i * 3;
      this.p[o] = a.p[0] + disp[0] + b.off[0] + (r() - 0.5) * 0.15;
      this.p[o + 1] = a.p[1] + disp[1] + b.off[1] + (r() - 0.5) * 0.1;
      this.p[o + 2] = a.p[2] + disp[2] + b.off[2] + (r() - 0.5) * 0.15;
      this.v[o] = (r() - 0.5) * 0.3; this.v[o + 1] = -0.1; this.v[o + 2] = (r() - 0.5) * 0.3;
      // orientation et rotation aléatoires
      const ax = r() * 2 - 1, ay = r() * 2 - 1, az = r() * 2 - 1, an = r() * Math.PI;
      const al = Math.hypot(ax, ay, az) || 1, sh = Math.sin(an / 2);
      const q = i * 4;
      this.q[q] = (ax / al) * sh; this.q[q + 1] = (ay / al) * sh; this.q[q + 2] = (az / al) * sh; this.q[q + 3] = Math.cos(an / 2);
      this.w[o] = (r() - 0.5) * 6; this.w[o + 1] = (r() - 0.5) * 3; this.w[o + 2] = (r() - 0.5) * 6;
      this.state[i] = AIR; this.airCount++;
      this.age[i] = 0;
      this.life[i] = GROUND_LIFE[0] + r() * (GROUND_LIFE[1] - GROUND_LIFE[0]);
      this.size[i] = PETAL_LEN * (0.8 + r() * 0.4);
      this.tone[i] = r() * r() * 0.6;
      this.phase[i] = r() * Math.PI * 2;
      this.freq[i] = 2.2 + r() * 1.8;
      made++;
    }
    return made;
  }

  /** Détache jusqu'à `n` pétales des fleurs visibles à moins de `radius` de `pos` (rafale souris). */
  emitNear(pos, radius, n, thin = 0) {
    const src = this.source;
    if (!src || !src.list.length || this.max === 0 || n <= 0) return 0;
    const { list, tree } = src;
    const r2 = radius * radius;
    const near = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (((b.seed * 7.31) % 1) <= thin * 1.1) continue;
      const a = tree.nodes[b.anchor].p;
      const dx = a[0] + b.off[0] - pos.x, dy = a[1] + b.off[1] - pos.y, dz = a[2] + b.off[2] - pos.z;
      if (dx * dx + dy * dy + dz * dz < r2) near.push(b);
    }
    if (!near.length) return 0;
    const saved = src.list;
    src.list = near;
    const made = this.emit(Math.min(n, near.length), thin);
    src.list = saved;
    return made;
  }

  /** Émission continue : rate pétales/s en moyenne. */
  emitRate(rate, dt, thin) {
    this.carry += rate * dt;
    const n = Math.floor(this.carry);
    if (n > 0) { this.carry -= n; this.emit(n, thin); }
  }

  update(dt) {
    const t0 = performance.now();
    const { p, v, q, w, state, age, U } = this;
    const wind = [0, 0, 0];
    const maxGround = this.max * GROUND_SHARE;
    for (let i = 0; i < this.max; i++) {
      const st = state[i];
      if (!st) continue;
      const o = i * 3, k = i * 4;
      age[i] += dt;
      if (st === AIR) {
        windAt(U, p[o], p[o + 1], p[o + 2], wind);
        // normale du pétale (q · ŷ)
        const qx = q[k], qy = q[k + 1], qz = q[k + 2], qw = q[k + 3];
        const nx = 2 * (qx * qy - qw * qz), ny = 1 - 2 * (qx * qx + qz * qz), nz = 2 * (qy * qz + qw * qx);
        const edge = 1 - Math.abs(ny); // 0 = à plat (freine), 1 = de profil (tombe vite)
        const fall = FALL_SPEED * (0.55 + 0.9 * edge);
        // portance oscillante : balancier le long d'un cap qui tourne lentement (zigzag + spirale),
        // plus forte quand le pétale est à plat (il plane), plus faible de profil (il plonge)
        const osc = Math.sin(age[i] * this.freq[i] + this.phase[i]) * (0.6 + 1.6 * (1 - edge));
        const heading = this.phase[i] * 3 + age[i] * (this.freq[i] - 3);
        const lx = Math.cos(heading), lz = Math.sin(heading);
        const ax = (wind[0] - v[o]) * RELAX + lx * osc + nx * 0.4;
        const ay = (wind[1] - fall - v[o + 1]) * RELAX;
        const az = (wind[2] - v[o + 2]) * RELAX + lz * osc + nz * 0.4;
        v[o] += ax * dt; v[o + 1] += ay * dt; v[o + 2] += az * dt;
        p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
        // culbute : plus vite quand l'air glisse sur le pétale
        const rel = Math.hypot(wind[0] - v[o], wind[2] - v[o + 2]) + 0.6;
        integrate(q, k, w[o] * rel, w[o + 1] * rel, w[o + 2] * rel, dt);
        if (p[o + 1] <= 0.012) {
          // pose au sol, à plat, orientation horizontale aléatoire
          p[o + 1] = 0.012;
          const yaw = this.rand() * Math.PI * 2, tilt = (this.rand() - 0.5) * 0.25;
          q[k] = Math.sin(tilt / 2); q[k + 1] = Math.sin(yaw / 2) * Math.cos(tilt / 2); q[k + 2] = 0; q[k + 3] = Math.cos(yaw / 2) * Math.cos(tilt / 2);
          state[i] = GROUND; age[i] = 0; this.airCount--; this.groundCount++;
          if (this.groundCount > maxGround) this._killOldestGround();
        } else if (Math.abs(p[o]) > 30 || Math.abs(p[o + 2]) > 30 || p[o + 1] > 20 || age[i] > 120) {
          this._kill(i, AIR);
        }
      } else {
        // au sol : un coup de vent fort le relance
        windAt(U, p[o], 0.2, p[o + 2], wind);
        const ws = Math.hypot(wind[0], wind[2]);
        if (ws > 1.3 && this.rand() < dt * 3) {
          state[i] = AIR; this.groundCount--; this.airCount++;
          v[o] = wind[0] * 0.6; v[o + 1] = 0.6 + this.rand() * 0.6; v[o + 2] = wind[2] * 0.6;
          p[o + 1] = 0.05; age[i] = 0;
        } else if (age[i] > this.life[i]) {
          this._kill(i, GROUND);
        }
      }
    }
    this._upload();
    this.cpuMs = performance.now() - t0;
  }

  _kill(i, st) {
    this.state[i] = 0;
    if (st === AIR) this.airCount--; else this.groundCount--;
    this.free.push(i);
  }

  _killOldestGround() {
    let best = -1, bestAge = -1;
    for (let i = 0; i < this.max; i++) if (this.state[i] === GROUND && this.age[i] > bestAge) { bestAge = this.age[i]; best = i; }
    if (best >= 0) this._kill(best, GROUND);
  }

  _upload() {
    const ps = this.aPS.array, qa = this.aQ.array, ma = this.aM.array;
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      const st = this.state[i];
      if (!st) continue;
      const o = i * 3, k = i * 4;
      ps[n * 4] = this.p[o]; ps[n * 4 + 1] = this.p[o + 1]; ps[n * 4 + 2] = this.p[o + 2]; ps[n * 4 + 3] = this.size[i];
      qa[n * 4] = this.q[k]; qa[n * 4 + 1] = this.q[k + 1]; qa[n * 4 + 2] = this.q[k + 2]; qa[n * 4 + 3] = this.q[k + 3];
      // fondu : apparition rapide, disparition en fin de vie au sol
      let fade = Math.min(1, this.age[i] * 4 + (st === GROUND ? 1 : 0));
      if (st === GROUND) fade = Math.min(1, Math.max(0, (this.life[i] - this.age[i]) / 3));
      ma[n * 2] = this.tone[i] + (st === GROUND ? 2 : 0); ma[n * 2 + 1] = fade;
      n++;
    }
    const g = this.mesh.geometry;
    g.instanceCount = n;
    for (const [attr, size] of [[this.aPS, 4], [this.aQ, 4], [this.aM, 2]]) {
      attr.clearUpdateRanges();
      if (n) attr.addUpdateRange(0, n * size);
      attr.needsUpdate = true;
    }
  }
}

/** q ← q + ½ (ω ⊗ q) dt, renormalisé. */
function integrate(q, k, wx, wy, wz, dt) {
  const x = q[k], y = q[k + 1], z = q[k + 2], w = q[k + 3];
  const h = 0.5 * dt;
  let nx = x + h * (wx * w + wy * z - wz * y);
  let ny = y + h * (wy * w + wz * x - wx * z);
  let nz = z + h * (wz * w + wx * y - wy * x);
  let nw = w - h * (wx * x + wy * y + wz * z);
  const l = Math.hypot(nx, ny, nz, nw) || 1;
  q[k] = nx / l; q[k + 1] = ny / l; q[k + 2] = nz / l; q[k + 3] = nw / l;
}

function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
