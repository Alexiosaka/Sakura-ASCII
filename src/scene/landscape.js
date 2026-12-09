// Paysage de fond, façon estampe : trois plans de collines et de montagnes tout autour de la scène
// (la caméra tourne à 360°). Entièrement procédural (aucun fichier) : le relief change avec la graine.
//
// Chaque plan est une BANDE DE TERRAIN polaire (rayon R − D devant … R + D derrière) : le profil des
// sommets h(θ) (somme de bosses et d'harmoniques, périodique : pas de raccord) donne la ligne de crête ;
// le versant avant descend jusqu'à la plaine, creusé de ravines et de contreforts qui descendent des
// sommets. Les normales (calculées sur CPU) donnent un vrai modelé sous la lumière du soleil ou de la
// lune : faces éclairées en matière dense, faces à l'ombre claires-semées, avec des hachures le long de
// la ligne de plus grande pente (comme une estampe), crête en traits là où elle penche.
// Tout est ancré dans le monde, à une échelle d'au moins trois cases : rien ne fourmille en rotation.
import * as THREE from 'three';
import { asciiShaderMaterial } from '../ascii/AsciiRenderer.js';
import { LIGHT_GLSL, NOISE_GLSL } from './wind.js';
import { createRng } from './rng.js';

const SEGMENTS = 360;   // le long de l'anneau
const ROWS = 18;        // à travers la bande (avant → arrière)
// Chaque plan est une suite de reliefs distincts (n bosses de largeur w en radians, hauteur h en m),
// réunis par un maximum : des collines et des sommets séparés par des cols, lisibles dans un champ
// de 60°. Les yeux sont vers 5 m : les crêtes lointaines dépassent un peu l'horizon et se découpent
// sur le ciel, les collines proches restent dessous.
// D : profondeur du versant avant (m) ; gully : longueur d'onde des ravines (m) ; I : intensité de base.
const LAYERS = [
  { R: 44, base: 0.2, n: 24, w: [0.08, 0.22], h: [1.2, 4.2], cone: 2.0, I: 0.62, D: 7, gully: 5 },   // collines
  { R: 66, base: 1.0, n: 20, w: [0.06, 0.16], h: [2.5, 6.5], cone: 1.6, I: 0.5, D: 11, gully: 7 },   // contreforts
  { R: 96, base: 2.0, n: 16, w: [0.04, 0.12], h: [4, 10], cone: 1.25, I: 0.42, D: 16, gully: 10 },   // montagnes
];

const VERT = /* glsl */ `
${LIGHT_GLSL}
in vec3 aNormalT;  // normale du terrain
in float aLayer;   // 0 proche … 1 lointain
in vec2 aRadial;   // direction horizontale vers l'extérieur
in vec2 aCrest;    // hauteur de la crête à cet azimut, rayon de la crête
in vec2 aLook;     // intensité de base du plan, coordonnée le long de l'anneau (m)
in float aSlope;   // pente de la crête le long de l'anneau (dh/ds)
out vec3 vN;
out float vLayer;
out vec2 vRadial;
out vec2 vCrest;
out float vBase;
out float vS;
out vec2 vDir;
out vec2 vFall;
out vec3 vW;
void main() {
  vN = aNormalT; vLayer = aLayer; vRadial = aRadial; vCrest = aCrest; vBase = aLook.x; vS = aLook.y;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 p0 = vp * w;
  // direction de la crête à l'écran (tangente du profil)
  vec3 T = normalize(vec3(-aRadial.y, aSlope, aRadial.x));
  vec4 p1 = vp * vec4(w.xyz + T, 1.0);
  vec2 sd = (p1.xy / p1.w - p0.xy / p0.w) * uViewport;
  vDir = dot(sd, sd) > 1e-10 ? sd : vec2(1.0, 0.0);
  // ligne de plus grande pente (descendante) à l'écran : la pesanteur projetée sur le terrain
  vec3 g = vec3(0.0, -1.0, 0.0) + aNormalT * aNormalT.y;
  g = dot(g, g) > 1e-6 ? normalize(g) : vec3(0.0, -1.0, 0.0);
  vec4 p2 = vp * vec4(w.xyz + g, 1.0);
  vec2 fd = (p2.xy / p2.w - p0.xy / p0.w) * uViewport;
  vFall = dot(fd, fd) > 1e-10 ? fd : vec2(0.0, -1.0);
  gl_Position = p0;
}`;

const FRAG = /* glsl */ `
${LIGHT_GLSL}
${NOISE_GLSL}
uniform float uLandI;     // présence d'ensemble (réglage LANDSCAPE × luminosité du décor)
uniform float uSkyLight;  // lumière du ciel (jour 1, nuit ~0,55)
uniform float uDaylight;  // 1 en plein jour, 0 la nuit : la lune modèle moins que le soleil
in vec3 vN;
in float vLayer;
in vec2 vRadial;
in vec2 vCrest;
in float vBase;
in float vS;
in vec2 vDir;
in vec2 vFall;
in vec3 vW;
void main() {
  vec3 n = normalize(vN);
  // profondeur sous la crête, en lignes de caractères vues depuis la caméra (élévations angulaires)
  vec2 cxz = vRadial * vCrest.y;
  float elC = atan(vCrest.x - cameraPosition.y, distance(cxz, cameraPosition.xz));
  float elP = atan(vW.y - cameraPosition.y, distance(vW.xz, cameraPosition.xz));
  float rows = max(elC - elP, 0.0) / uCellWorld;
  float ridge = 1.0 - smoothstep(0.7, 1.4, rows);

  // modelé : la lumière principale (soleil ou lune) sur la normale du terrain, plus le ciel
  float lam = dot(n, uLightDir);
  float keyK = mix(0.55, 1.0, uDaylight);
  float lit = smoothstep(-0.1, 0.75, lam) * keyK;
  float sky = 0.5 + 0.5 * n.y;  // les pentes douces reçoivent plus de ciel que les faces raides
  float slab = vnoise(vW.xz / 4.0 + 1.7) * 0.5 + vnoise(vW.zy / 4.0 + 4.2) * 0.5;
  float Ibody = (0.12 + 0.05 * vBase + 0.34 * lit + 0.1 * sky * uSkyLight + 0.06 * slab) * uLandI * mix(1.0, uSkyLight, 0.5);
  float Iridge = vBase * 1.2 * uLandI * uSkyLight * (0.75 + 0.35 * lit) * ridge;

  // hachures de pente partout : chaque case du corps est un trait le long de la ligne de plus grande pente
  // (/ sur un flanc, \\ sur l'autre, | dans les pentes raides) ; la lumière en règle l'éclat, et l'ombre
  // profonde reste vide. Aucun motif plus fin que le relief : rien ne bascule d'une image à l'autre en rotation.
  float steepK = smoothstep(0.04, 0.2, 1.0 - n.y);  // sur le plat, pas de trait (il serait horizontal : des rangées)
  float I = max(Iridge, Ibody);

  // perspective aérienne : les plans lointains plus pâles, plus bleus, moins contrastés ; le pied s'y fond
  float foot = 1.0 - smoothstep(0.2, 1.2 + 1.5 * vLayer, vW.y);
  float aer = mix((0.2 + 0.5 * vLayer) * (1.0 - 0.4 * ridge), 0.85, foot * 0.7);
  vec3 pq = vW / (vCrest.y * uCellWorld * 2.0);
  float pat = smoothstep(0.35, 0.65, vnoise(pq.xy + 3.1) * 0.5 + vnoise(pq.zy + 8.7) * 0.5);

  // trait : crête qui penche (/ \\), sinon hachure le long de la pente
  float slope = smoothstep(0.22, 0.42, abs(vDir.y) / max(length(vDir), 1e-4));
  float crestLine = ridge * slope;
  vec2 dir = crestLine > 0.5 ? vDir : vFall;
  float line = max(crestLine, steepK * (1.0 - ridge)) * (1.0 - foot * 0.6);
  asciiExtra(dir, line, pat, aer);
  // ton : plan (proche → lointain), un peu plus froid à l'ombre
  asciiOutX(I, clamp(vLayer + 0.25 * (1.0 - lit), 0.0, 1.0), vec4(0.0), vec4(1.0, 0.0, 0.0, 0.0), 1.0, 0.0);
}`;

function profile(rng, layer) {
  const bumps = Array.from({ length: layer.n }, () => [rng.range(0, Math.PI * 2), rng.range(...layer.w), rng.range(...layer.h)]);
  // un peu de rugosité sur les versants (quelques dizaines de centimètres)
  const harm = Array.from({ length: 6 }, (_, i) => [12 + i * 9, rng.range(0, Math.PI * 2), rng.range(0.1, 0.25)]);
  const vals = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = (i / SEGMENTS) * Math.PI * 2;
    let h = 0;
    for (const [c, w, a] of bumps) {
      const d = Math.abs(((t - c + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / w;
      h = Math.max(h, a * Math.exp(-Math.pow(d, layer.cone))); // cone < 2 : sommet plus pointu
    }
    for (const [k, ph, a] of harm) h += a * Math.sin(k * t + ph) * Math.min(1, h);
    vals.push(layer.base + Math.max(0, h));
  }
  return vals;
}

// bruit 1D périodique lisse (ravines) : somme de sinus de phases tirées au hasard
function gullyField(rng, R, lambda) {
  const circ = 2 * Math.PI * R;
  const waves = Array.from({ length: 5 }, (_, i) => {
    const k = Math.max(1, Math.round(circ / (lambda * (0.7 + 0.25 * i))));
    return [k, rng.range(0, Math.PI * 2), 1 / (1 + 0.6 * i), rng.range(-0.6, 0.6)];
  });
  const norm = waves.reduce((s, w) => s + w[2], 0);
  // t : angle ; u : position à travers la bande (-1 avant … 0 crête) ; les ravines se courbent un peu en descendant
  return (t, u) => {
    let v = 0;
    for (const [k, ph, a, bend] of waves) v += a * Math.sin(k * t + ph + bend * u * 2.0);
    v /= norm;
    return 1 - Math.abs(v) * 2; // « ridged » : arêtes vives (contreforts), creux larges (ravines)
  };
}

// Fond des reliefs (passe arrière-plan du rendu ASCII, calque à part) : leur matière, sombre, posée derrière
// leurs glyphes à la place du ciel. Teinte du relief (proche → lointain) mêlée à la brume, plus transparente
// au loin (le ciel transparaît : perspective aérienne). Couleur prémultipliée, opacité en alpha.
const BACKDROP_VERT = /* glsl */ `
in float aLayer;
out float vLayer;
void main() {
  vLayer = aLayer;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const BACKDROP_FRAG = /* glsl */ `
uniform vec3 uRock;
uniform vec3 uRockFar;
uniform vec3 uTint;
uniform vec3 uHazeCol;
uniform float uSkyLight;
uniform float uTone;   // force de la matière (≈ 0,3 : elle reste un fond)
in float vLayer;
layout(location = 0) out highp vec4 oColor;
void main() {
  vec3 c = mix(uRock, uRockFar, vLayer) * uTint;
  c = mix(c, uHazeCol, 0.3 + 0.4 * vLayer) * uTone * mix(0.45, 1.0, clamp((uSkyLight - 0.55) / 0.45, 0.0, 1.0));
  float a = 1.0 - 0.3 * vLayer;
  oColor = vec4(c * a, a);
}`;

/**
 * backdrop : { layer, rock, rockFar ('#rrggbb'), tone } — fond des reliefs rendu sur ce calque (null : aucun).
 */
export function createLandscape(U, { strength = 1, decor = 1, backdrop = null } = {}) {
  const group = new THREE.Group();
  const uniforms = { ...U, uLandI: { value: strength * Math.min(1.6, 0.6 + 0.4 * decor) }, uSkyLight: { value: 1 }, uDaylight: { value: 1 } };
  const material = asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms });
  // couleurs écrites telles quelles (sRGB direct, comme tout le rendu ASCII)
  const hx = (h) => { const n = parseInt(h.slice(1), 16); return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  const bdUniforms = {
    uRock: { value: hx(backdrop?.rock || '#808080') }, uRockFar: { value: hx(backdrop?.rockFar || '#808080') },
    uTint: { value: new THREE.Vector3(1, 1, 1) }, uHazeCol: { value: new THREE.Vector3(0.3, 0.33, 0.4) },
    uSkyLight: uniforms.uSkyLight, uTone: { value: backdrop?.tone ?? 0.3 },
  };
  const bdMaterial = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BACKDROP_VERT, fragmentShader: BACKDROP_FRAG, uniforms: bdUniforms, side: THREE.DoubleSide });
  let mesh = null, bdMesh = null;

  function build(seed) {
    if (mesh) { group.remove(mesh); mesh.geometry.dispose(); }
    if (bdMesh) { group.remove(bdMesh); bdMesh = null; }
    if (strength <= 0) return;
    const rng = createRng(`${seed}/landscape`);
    const pos = [], nrm = [], lay = [], rad = [], crest = [], look = [], slope = [], idx = [];
    LAYERS.forEach((layer, li) => {
      const h = profile(rng, layer);
      const off = rng.range(0, Math.PI * 2);
      const gully = gullyField(createRng(`${seed}/gully/${li}`), layer.R, layer.gully);
      const NU = ROWS + 1;
      // u de -1 (pied, devant) à +0,35 (derrière la crête, caché) ; plus de rangées près de la crête
      const us = Array.from({ length: NU }, (_, j) => { const t = j / ROWS; return -1 + 1.35 * (1 - Math.pow(1 - t, 1.6)); });
      const height = (i, u) => {
        const ii = ((i % SEGMENTS) + SEGMENTS) % SEGMENTS;
        const top = h[ii];
        const t = (ii / SEGMENTS) * Math.PI * 2 + off;
        // coupe : versant avant en pente concave jusqu'à la plaine, arrière plus court
        const across = u < 0 ? Math.exp(-Math.pow(-u / 0.62, 1.7)) : Math.exp(-Math.pow(u / 0.3, 2));
        const front = u < 0 ? -u : 0;
        // ravines et contreforts : nuls sur la crête et au pied, forts à mi-pente, proportionnels au relief
        const relief = Math.max(0, top - 0.3);
        const g = gully(t, u) * relief * 0.22 * Math.sin(Math.PI * Math.min(1, front));
        return Math.max(-0.4, top * across + g - 0.35 * front * front);
      };
      const start = pos.length / 3;
      const ds = (2 * Math.PI * layer.R) / SEGMENTS;
      for (let i = 0; i <= SEGMENTS; i++) {
        const t = (i / SEGMENTS) * Math.PI * 2 + off;
        const cx = Math.cos(t), cz = Math.sin(t);
        const sl = (h[(i + 1) % SEGMENTS] - h[(i - 1 + SEGMENTS) % SEGMENTS]) / (2 * ds);
        for (let j = 0; j < NU; j++) {
          const u = us[j];
          const r = layer.R + u * layer.D;
          const y = height(i, u);
          pos.push(cx * r, y, cz * r);
          // normale par différences finies (le long de l'anneau et à travers la bande)
          const du = 0.02;
          const dydu = (height(i, u + du) - height(i, u - du)) / (2 * du * layer.D);       // par mètre vers l'extérieur
          const dyds = (height(i + 1, u) - height(i - 1, u)) / (2 * (2 * Math.PI * r) / SEGMENTS); // par mètre le long
          const tx = -cz, tz = cx; // tangente le long de l'anneau
          const n = new THREE.Vector3(-(dydu * cx + dyds * tx), 1, -(dydu * cz + dyds * tz)).normalize();
          nrm.push(n.x, n.y, n.z);
          lay.push(li / (LAYERS.length - 1));
          rad.push(cx, cz);
          crest.push(h[i % SEGMENTS], layer.R);
          look.push(layer.I, t * layer.R);
          slope.push(sl);
          if (i < SEGMENTS && j < ROWS) {
            const a = start + i * NU + j, b = a + NU;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
          }
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aNormalT', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(lay, 1));
    geo.setAttribute('aRadial', new THREE.Float32BufferAttribute(rad, 2));
    geo.setAttribute('aCrest', new THREE.Float32BufferAttribute(crest, 2));
    geo.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 2));
    geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(slope, 1));
    geo.setIndex(idx);
    mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    material.side = THREE.DoubleSide;
    group.add(mesh);
    if (backdrop) {
      // même géométrie, seulement sur le calque de l'arrière-plan (invisible pour le rendu de la scène)
      bdMesh = new THREE.Mesh(geo, bdMaterial);
      bdMesh.frustumCulled = false;
      bdMesh.layers.set(backdrop.layer);
      group.add(bdMesh);
    }
  }

  return {
    group,
    build,
    /** Lumière du ciel reçue par le paysage (le jour, la nuit). */
    setSkyLight(v) { uniforms.uSkyLight.value = v; },
    /** Part du soleil dans la lumière principale (1 jour, 0 nuit). */
    setDaylight(v) { uniforms.uDaylight.value = v; },
    /** Fond des reliefs : teinte de l'éclairage et couleur de la brume (Vector3). */
    setBackdropLight(tint, haze) { bdUniforms.uTint.value.copy(tint); bdUniforms.uHazeCol.value.copy(haze); },
  };
}
