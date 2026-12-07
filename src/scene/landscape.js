// Paysage de fond, façon estampe : trois plans de collines et de montagnes tout autour de la scène
// (la caméra tourne à 360°), en glyphes très légers gris-bleu qui s'effacent avec la distance.
// Entièrement procédural (aucun fichier) : le relief change avec la graine.
//
// Chaque plan est un anneau vertical dont le profil h(θ) est une somme d'harmoniques (périodique
// par construction : pas de raccord) plus quelques sommets. Le rendu est celui d'une silhouette :
// une crête continue, épaisse d'environ une ligne de caractères quelle que soit la distance,
// un peu plus claire, puis un corps plein et léger jusqu'au pied, qui repose sur la plaine
// (l'herbe du sol va jusqu'à l'anneau des collines). Aucun bruit : pas de fragments de pointillés.
import * as THREE from 'three';
import { asciiShaderMaterial } from '../ascii/AsciiRenderer.js';
import { LIGHT_GLSL, NOISE_GLSL } from './wind.js';
import { createRng } from './rng.js';

const SEGMENTS = 360;
// rayon, hauteur de base, amplitude, nombre de sommets, intensité de base
// Chaque plan est une suite de reliefs distincts (n bosses de largeur w en radians, hauteur h en m),
// réunis par un maximum : des collines et des sommets séparés par des cols, lisibles dans un champ
// de 60°. Les yeux sont vers 5 m : les crêtes lointaines dépassent un peu l'horizon et se découpent
// sur le ciel, les collines proches restent dessous et portent le dégradé.
const LAYERS = [
  { R: 44, base: 0.2, n: 24, w: [0.08, 0.22], h: [1.2, 4.2], cone: 2.0, I: 0.62, fill: 3.5 }, // collines
  { R: 66, base: 1.0, n: 20, w: [0.06, 0.16], h: [2.5, 6.5], cone: 1.6, I: 0.5, fill: 2.5 },  // contreforts
  { R: 96, base: 2.0, n: 16, w: [0.04, 0.12], h: [4, 10], cone: 1.25, I: 0.42, fill: 2 },     // montagnes
];

const VERT = /* glsl */ `
${LIGHT_GLSL}
in float aV;      // 0 au pied, 1 sur la crête
in float aLayer;  // 0 proche … 1 lointain
in vec2 aRadial;  // direction horizontale vers l'extérieur
in float aTop;    // hauteur de la crête au-dessus de ce point
in vec2 aLook;    // intensité de base du plan, profondeur de son dégradé (en lignes)
in vec2 aRS;      // rayon de l'anneau, pente de la crête (dh/ds)
out float vBase;
out float vFill;
out float vV;
out float vTop;
out float vLayer;
out float vR;
out vec2 vRadial;
out vec2 vDir;
out vec3 vW;
void main() {
  vV = aV; vLayer = aLayer; vRadial = aRadial; vTop = aTop; vBase = aLook.x; vFill = aLook.y; vR = aRS.x;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  // direction de la crête à l'écran (tangente du profil) : les traits de crête et les strates la suivent
  vec3 T = normalize(vec3(-aRadial.y, aRS.y, aRadial.x));
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 p0 = vp * w, p1 = vp * vec4(w.xyz + T, 1.0);
  vec2 sd = (p1.xy / p1.w - p0.xy / p0.w) * uViewport;
  vDir = dot(sd, sd) > 1e-10 ? sd : vec2(1.0, 0.0);
  gl_Position = p0;
}`;

const FRAG = /* glsl */ `
${LIGHT_GLSL}
${NOISE_GLSL}
uniform float uLandI;     // présence d'ensemble (réglage LANDSCAPE × luminosité du décor)
uniform float uSkyLight;  // lumière du ciel (jour 1, nuit ~0,55)
in float vV;
in float vTop;
in float vLayer;
in float vR;
in vec2 vRadial;
in vec2 vDir;
in vec3 vW;
in float vBase;
in float vFill;
void main() {
  float below = max(vTop - vW.y, 0.0);
  // profondeur sous la crête, comptée en lignes de caractères vues depuis la caméra (épaisseur de la crête)
  float rows = below / (distance(vW, cameraPosition) * uCellWorld);
  // la même, mais ancrée dans le monde (rayon de l'anneau au lieu de la distance à la caméra) : strates
  float wrows = below / (vR * uCellWorld);
  // crête continue (≈ 1 ligne et demie), tracée en traits qui suivent la pente
  float ridge = 1.0 - smoothstep(0.7, 1.3, rows);
  // versants tournés vers l'astre un peu plus clairs (la face visible regarde le centre)
  vec2 L = uLightDir.xz / max(length(uLightDir.xz), 1e-3);
  float side = 0.85 - 0.15 * dot(vRadial, L);
  float Iridge = vBase * 1.25 * uLandI * uSkyLight * side * ridge;
  // corps : roche. Sur les flancs raides, des hachures parallèles à la crête (comme une estampe),
  // fines, espacées et de plus en plus rares en descendant ; rien sur les parties plates (pas de rangées)
  float steep = smoothstep(0.3, 0.65, abs(vDir.y) / max(length(vDir), 1e-4));
  float k = wrows / mix(3.5, 4.5, vLayer);
  float stripe = 1.0 - smoothstep(0.05, 0.12, abs(fract(k + 0.5) - 0.5));
  float strata = stripe * step(0.9, k) * exp(-k / mix(3.0, 1.8, vLayer)) * (1.0 - ridge) * steep;
  // grain de la roche : grandes plaques (plusieurs cases), ancrées dans le monde, sans fragments
  float slab = vnoise(vW.xy / 3.0 + 1.7) * 0.5 + vnoise(vW.zy / 3.0 + 4.2) * 0.5;
  // grain fin (≈ une case, ancré sur l'anneau) : semis clairsemé de glyphes plutôt qu'un aplat
  // de points (sur une grille monospace, un aplat du glyphe le plus léger se lit en pointillés)
  vec3 gq = vW / (vR * uCellWorld * vec3(1.6, 2.2, 1.6)); // plaques de 2 à 3 cases : rien de plus fin qu'une case
  float grain = vnoise(gq.xy + 0.5) * 0.5 + vnoise(gq.zy + 9.1) * 0.5;
  // intensité douce (grandes plaques) ; la matière vient des variantes de même encre (: ;  = +),
  // qui glissent avec le relief sans faire clignoter la lumière
  float Ibody = (0.2 + 0.06 * vBase + 0.16 * slab + 0.06 * grain) * uLandI * mix(1.0, uSkyLight, 0.6) * side;
  float I = max(Iridge, Ibody + 0.2 * strata * uLandI * uSkyLight);
  // brume au pied : la base des reliefs se fond dans une bande basse, légère et morcelée
  float foot = (1.0 - smoothstep(0.05, 0.6 + 0.9 * vLayer, vW.y)) * smoothstep(0.25, 0.55, slab);
  I = mix(I, (0.18 + 0.04 * vBase) * uLandI * mix(1.0, uSkyLight, 0.5), foot);
  // perspective aérienne : les plans lointains plus pâles, plus bleus, moins contrastés
  // (la crête un peu moins : la silhouette reste nette jusqu'au dernier plan)
  float aer = mix((0.2 + 0.5 * vLayer) * (1.0 - 0.4 * ridge), 1.0, foot);
  vec3 pq = vW / (vR * uCellWorld * 2.0);
  float pat = smoothstep(0.35, 0.65, vnoise(pq.xy + 3.1) * 0.5 + vnoise(pq.zy + 8.7) * 0.5);
  // crête en traits seulement là où elle penche (/ \) ; une crête plate reste en matière de roche,
  // plus dense que le corps (pas de longue ligne de tirets qui se lirait comme un soulignement)
  float slope = smoothstep(0.22, 0.42, abs(vDir.y) / max(length(vDir), 1e-4));
  float line = max(ridge * slope, smoothstep(0.25, 0.5, strata)) * (1.0 - foot);
  asciiExtra(vDir, line, pat, aer);
  asciiOutX(I, vLayer, vec4(0.0), vec4(1.0 - foot, 0.0, 0.0, foot), 1.0, 0.0);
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

export function createLandscape(U, { strength = 1, decor = 1 } = {}) {
  const group = new THREE.Group();
  const uniforms = { ...U, uLandI: { value: strength * Math.min(1.6, 0.6 + 0.4 * decor) }, uSkyLight: { value: 1 } };
  const material = asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms });
  let mesh = null;

  function build(seed) {
    if (mesh) { group.remove(mesh); mesh.geometry.dispose(); }
    if (strength <= 0) return;
    const rng = createRng(`${seed}/landscape`);
    const pos = [], v = [], lay = [], rad = [], top = [], look = [], rs = [], idx = [];
    LAYERS.forEach((layer, li) => {
      const h = profile(rng, layer);
      const off = rng.range(0, Math.PI * 2);
      const start = pos.length / 3;
      for (let i = 0; i <= SEGMENTS; i++) {
        const t = (i / SEGMENTS) * Math.PI * 2 + off;
        const cx = Math.cos(t), cz = Math.sin(t);
        // pied sous le sol, crête au profil
        pos.push(cx * layer.R, -4, cz * layer.R, cx * layer.R, h[i], cz * layer.R);
        v.push(0, 1);
        top.push(h[i], h[i]);
        look.push(layer.I, layer.fill, layer.I, layer.fill);
        lay.push(li / (LAYERS.length - 1), li / (LAYERS.length - 1));
        rad.push(cx, cz, cx, cz);
        // pente de la crête (dh/ds, s = abscisse le long de l'anneau)
        const ds = (2 * Math.PI * layer.R) / SEGMENTS;
        const sl = (h[(i + 1) % SEGMENTS] - h[(i - 1 + SEGMENTS) % SEGMENTS]) / (2 * ds);
        rs.push(layer.R, sl, layer.R, sl);
        if (i < SEGMENTS) {
          const a = start + i * 2;
          // faces tournées vers le centre (la caméra est toujours à l'intérieur)
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aV', new THREE.Float32BufferAttribute(v, 1));
    geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(lay, 1));
    geo.setAttribute('aRadial', new THREE.Float32BufferAttribute(rad, 2));
    geo.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
    geo.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 2));
    geo.setAttribute('aRS', new THREE.Float32BufferAttribute(rs, 2));
    geo.setIndex(idx);
    mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    material.side = THREE.DoubleSide;
    group.add(mesh);
  }

  return {
    group,
    build,
    /** Lumière du ciel reçue par le paysage (le jour, la nuit). */
    setSkyLight(v) { uniforms.uSkyLight.value = v; },
  };
}
