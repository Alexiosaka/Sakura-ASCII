// Bois de l'arbre : tubes le long des chaînes, fusionnés en un seul draw call.
// La croissance (étirement de chaque segment) et la flexion au vent sont calculées dans le vertex shader.
import * as THREE from 'three';
import { asciiShaderMaterial } from '../../ascii/AsciiRenderer.js';
import { WIND_GLSL, LIGHT_GLSL, NOISE_GLSL } from '../wind.js';

const TAU = Math.PI * 2;

const VERT = /* glsl */ `
${WIND_GLSL}
${LIGHT_GLSL}
uniform float uGrow;
in vec3 aAxis;
in vec3 aPrev;
in vec3 aNormal;
in vec4 aBirth; // naissance du nœud précédent, de ce nœud, occlusion, position angulaire
in vec4 aWind;  // longueur depuis la racine, rayon de flexion, phase, rayon
out vec3 vN;
out vec3 vW;
out float vCov;
out float vAO;
out float vPath;
out float vU;
out float vR;
out vec2 vDir;
void main() {
  float b0 = aBirth.x, b1 = aBirth.y;
  float s = clamp((uGrow - b0) / max(b1 - b0, 1e-4), 0.0, 1.0);
  vec3 c = mix(aPrev, aAxis, s);
  float alive = step(b0, uGrow) * step(0.0001, uGrow);
  float thick = alive * mix(0.3, 1.0, smoothstep(b0, b0 + 0.3, uGrow));
  c += branchDisp(c, aWind.x, aWind.y, aWind.z);
  float r = aWind.w * thick;
  // épaisseur minimale projetée (un demi sous-échantillon) : le rameau fin ne clignote pas,
  // sa couverture baisse d'autant
  float minR = 0.5 * uPixelWorld * distance(c, cameraPosition);
  float rr = r > 0.0 ? max(r, minR) : 0.0;
  vCov = r > 0.0 ? r / rr : 0.0;
  vec3 w = c + aNormal * rr;
  vN = aNormal;
  vW = w;
  vAO = aBirth.z;
  vPath = aWind.x;
  vU = aBirth.w;
  vR = aWind.w;
  // direction de la branche à l'écran (axe du segment), pour les traits orientés
  vec3 ax = aAxis - aPrev;
  ax = dot(ax, ax) > 1e-8 ? normalize(ax) : vec3(0.0, 1.0, 0.0);
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 p0 = vp * vec4(c, 1.0), p1 = vp * vec4(c + ax * 0.05, 1.0);
  vec2 sd = (p1.xy / p1.w - p0.xy / p0.w) * uViewport;
  vDir = dot(sd, sd) > 1e-10 ? sd : vec2(0.0, 1.0);
  gl_Position = vp * vec4(w, 1.0);
}`;

const FRAG = /* glsl */ `
${LIGHT_GLSL}
${NOISE_GLSL}
in float vR;
in vec2 vDir;
in vec3 vN;
in vec3 vW;
in float vCov;
in float vAO;
in float vPath;
in float vU;
void main() {
  if (vCov <= 0.0) discard;
  vec3 n = normalize(vN);
  float lam = max(dot(n, uLightDir), 0.0);
  vec3 V = normalize(cameraPosition - vW);
  // lenticelles du cerisier : bandes horizontales sur l'écorce
  float bands = smoothstep(0.45, 0.95, sin(vPath * 34.0 + sin(vU * 6.2831 * 2.0) * 0.8));
  float I = (uAmbient * 1.15 + uKey * 1.1 * lam + fillRim(n, V, 0.22, 0.14, 0.45)) * vAO;
  I *= 1.0 - 0.22 * bands;
  // pied du tronc et racines : s'assombrissent en entrant dans le sol (contact, herbe)
  I *= 0.62 + 0.38 * smoothstep(-0.12, 0.4, vW.y);
  // bois plafonné : il ne dépasse jamais l'éclat des fleurs
  I = I / (1.0 + 0.3 * I);
  // écorce : fibres le long de la branche (bruit étiré, ancré sur l'écorce : il suit l'arbre)
  vec2 bark = vec2(vU * 6.2831 * max(vR, 0.02) / 0.07, vPath / 0.2);
  float fiber = vnoise(bark) * 0.65 + vnoise(bark * 2.1 + 7.3) * 0.35;
  I *= 0.84 + 0.3 * fiber;
  // session 7 ter : écorce plus détaillée — sillons sombres le long de la branche (bruit en crête, étiré), crêtes
  // éclairées, lenticelles plus marquées et plus fines sur le tronc ; tout est ancré sur l'écorce (aucun scintillement)
  vec2 bk = vec2(vU * 6.2831 * max(vR, 0.03) / 0.045, vPath / 0.35);
  float ridge = 1.0 - abs(2.0 * vnoise(bk + 1.7) - 1.0);          // 1 sur la crête, 0 dans le sillon
  float furrow = smoothstep(0.35, 0.05, ridge) * smoothstep(0.03, 0.08, vR); // sillons sur les branches épaisses
  float lent = smoothstep(0.55, 0.9, sin(vPath * 58.0 + vnoise(bk * 0.7) * 2.5)) * smoothstep(0.04, 0.1, vR);
  I *= (1.0 - 0.45 * furrow) * (1.0 - 0.25 * lent) * (0.92 + 0.16 * ridge);
  // motif (variante de glyphe) ancré sur l'écorce, à l'échelle d'une case environ
  float pat = smoothstep(0.3, 0.7, vnoise(vec2(vU * 6.2831 * max(vR, 0.02), vPath) / 0.1 + 3.1));
  asciiExtra(vDir, 1.0, pat, 0.0);
  asciiOut(I, bands, vec4(0.0, 1.0, 0.0, 0.0), vCov);
}`;

function sidesFor(r) {
  if (r > 0.09) return 12;
  if (r > 0.05) return 9;
  if (r > 0.025) return 6;
  if (r > 0.013) return 4;
  return 3;
}

export function buildTreeMesh(tree, U) {
  const { nodes, chains } = tree;
  // 1. liste des anneaux par chaîne
  const rings = [];
  let vCount = 0, iCount = 0;
  chains.forEach((chain, ci) => {
    const pts = [];
    if (chain.from >= 0) {
      const f = nodes[chain.from], first = nodes[chain.nodes[0]];
      pts.push({ p: f.p, r: first.r, path: f.path, birth: f.birth, ao: f.ao, flexR: f.r });
    }
    for (const id of chain.nodes) {
      const n = nodes[id];
      pts.push({ p: n.p, r: n.r, path: n.path, birth: n.birth, ao: n.ao, flexR: n.r });
    }
    if (pts.length < 2) return;
    const sides = sidesFor(pts[0].r);
    const phase = ((ci * 0.618034) % 1 + 1) % 1;
    rings.push({ pts, sides, phase, ci });
    vCount += pts.length * sides;
    iCount += (pts.length - 1) * sides * 6;
  });

  const position = new Float32Array(vCount * 3);
  const aAxis = new Float32Array(vCount * 3);
  const aPrev = new Float32Array(vCount * 3);
  const aNormal = new Float32Array(vCount * 3);
  const aBirth = new Float32Array(vCount * 4);
  const aWind = new Float32Array(vCount * 4);
  const index = new Uint32Array(iCount);

  let v = 0, ii = 0;
  const t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (const { pts, sides, phase, ci } of rings) {
    const base = v;
    n.set(0, 0, 0);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)].p, c = pts[Math.min(pts.length - 1, i + 1)].p;
      t.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
      if (i === 0) {
        // normale initiale quelconque perpendiculaire
        tmp.set(0, 1, 0);
        if (Math.abs(t.y) > 0.9) tmp.set(1, 0, 0);
        n.crossVectors(t, tmp).normalize();
      } else {
        // transport parallèle : pas de vrille le long du tube
        n.addScaledVector(t, -n.dot(t)).normalize();
      }
      b.crossVectors(t, n).normalize();
      const P = pts[i], Q = pts[Math.max(0, i - 1)];
      // écorce noueuse : bosses irrégulières autour des gros bois (rien sur les rameaux)
      const knotty = Math.min(1, Math.max(0, (P.r - 0.045) / 0.06));
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * TAU;
        const bump = 1 + knotty * (0.075 * Math.sin(3 * ang + P.path * 5.1 + ci) + 0.05 * Math.sin(5 * ang - P.path * 3.7 + ci * 2.3));
        d.copy(n).multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
        const o3 = v * 3, o4 = v * 4;
        const R = P.r * bump;
        position[o3] = P.p[0] + d.x * R; position[o3 + 1] = P.p[1] + d.y * R; position[o3 + 2] = P.p[2] + d.z * R;
        aAxis[o3] = P.p[0]; aAxis[o3 + 1] = P.p[1]; aAxis[o3 + 2] = P.p[2];
        aPrev[o3] = Q.p[0]; aPrev[o3 + 1] = Q.p[1]; aPrev[o3 + 2] = Q.p[2];
        aNormal[o3] = d.x; aNormal[o3 + 1] = d.y; aNormal[o3 + 2] = d.z;
        aBirth[o4] = i > 0 ? Q.birth : P.birth; aBirth[o4 + 1] = P.birth; aBirth[o4 + 2] = P.ao; aBirth[o4 + 3] = k / sides;
        aWind[o4] = P.path; aWind[o4 + 1] = P.flexR; aWind[o4 + 2] = phase; aWind[o4 + 3] = R;
        v++;
      }
    }
    for (let i = 0; i < pts.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a0 = base + i * sides + k, a1 = base + i * sides + ((k + 1) % sides);
        const b0 = a0 + sides, b1 = a1 + sides;
        // sens antihoraire vu de l'extérieur (t × ∂d pointe vers l'intérieur, donc on inverse)
        index[ii++] = a0; index[ii++] = a1; index[ii++] = b0;
        index[ii++] = a1; index[ii++] = b1; index[ii++] = b0;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('aAxis', new THREE.BufferAttribute(aAxis, 3));
  geo.setAttribute('aPrev', new THREE.BufferAttribute(aPrev, 3));
  geo.setAttribute('aNormal', new THREE.BufferAttribute(aNormal, 3));
  geo.setAttribute('aBirth', new THREE.BufferAttribute(aBirth, 4));
  geo.setAttribute('aWind', new THREE.BufferAttribute(aWind, 4));
  geo.setIndex(new THREE.BufferAttribute(index, 1));

  const mat = asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, side: THREE.FrontSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.triangles = iCount / 3;
  return mesh;
}
