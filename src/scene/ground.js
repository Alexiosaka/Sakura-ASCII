// Sol : prairie qui ondule au vent, pointes ocre, ombre portée de la couronne, tapis de pétales
// tombés sous l'arbre. Au premier plan, des touffes distinctes sur un fond d'herbe rase ; plus loin,
// un semis de brins qui va jusqu'au pied des collines (anneau de 44 m) : les reliefs sont posés dessus.
//
// Le bruit de l'herbe est ancré dans le monde mais choisi à l'échelle d'une case de caractère :
// deux octaves voisines sont fondues selon l'empreinte d'une case au sol (comme un mipmap).
// Ainsi une rangée lointaine n'est pas la moyenne uniforme d'un bruit trop fin (rangées de points),
// mais garde des touffes distinctes d'une case à l'autre.
import * as THREE from 'three';
import { asciiShaderMaterial } from '../ascii/AsciiRenderer.js';
import { WIND_GLSL, LIGHT_GLSL, NOISE_GLSL } from './wind.js';

export const GROUND_RADIUS = 70;
const MAX_LOBES = 12;

const VERT = /* glsl */ `
out vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
${WIND_GLSL}
${LIGHT_GLSL}
${NOISE_GLSL}
uniform vec4 uLobes[${MAX_LOBES}];  // ombre projetée selon la lumière : centre xz, rayon, force
uniform vec4 uCrown[${MAX_LOBES}];  // aplomb de la couronne : centre xz, rayon
uniform int uLobeCount;
uniform float uCarpet;              // abondance du tapis de pétales (cycle de floraison)
uniform float uGrassGain;           // luminosité du décor
uniform float uSkyLight;            // lumière du ciel (la même que celle du paysage de fond)
in vec3 vW;
// bruit ancré au sol, à l'échelle d'environ une case et demie
float cellNoise(vec2 q, float fp, float salt) {
  float L = log2(max(fp, 0.02) / 0.04);
  float l0 = floor(L), t = L - l0;
  float s0 = 0.04 * exp2(l0) * 1.5;
  float n0 = vnoise(q / s0 + l0 * 17.3 + salt);
  float n1 = vnoise(q / (s0 * 2.0) + (l0 + 1.0) * 17.3 + salt);
  return mix(n0, n1, t);
}
// Touffes du premier plan : grille irrégulière de « cell » mètres ; chaque maille porte au plus une
// touffe dont la présence, la position, la taille (rayon) et la hauteur sont tirées au hasard,
// ancrées au sol (rien ne change d'une image à l'autre). Renvoie (masque 0–1, hauteur 0–1,
// plus haute au cœur de la touffe).
vec2 tufts(vec2 q, float cell, float presence, vec2 radius, vec2 height, float salt) {
  vec2 g = floor(q / cell);
  float mask = 0.0, hgt = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = g + vec2(float(i), float(j)) + salt;
      if (hash12(c * 1.37 + 11.1) > presence) continue;
      vec2 ctr = (c - salt + 0.15 + 0.7 * vec2(hash12(c + 3.7), hash12(c + 8.1))) * cell;
      float rad = mix(radius.x, radius.y, hash12(c + 5.3));
      float ang = hash12(c + 2.9) * 3.1416;
      vec2 d2 = q - ctr;
      d2 = vec2(cos(ang) * d2.x + sin(ang) * d2.y, -sin(ang) * d2.x + cos(ang) * d2.y);
      float d = length(d2 * vec2(1.0, 1.4)) / rad; // un peu allongées, orientées au hasard
      float m = 1.0 - smoothstep(0.5, 1.0, d);
      if (m > mask) { mask = m; hgt = mix(height.x, height.y, hash12(c + 9.9)) * (1.0 - 0.45 * d); }
    }
  }
  return vec2(mask, hgt);
}
void main() {
  vec2 q = vW.xz;
  float r = length(q);
  float dc = distance(vW, cameraPosition);
  // le sol s'arrête au pied des premières collines (anneau de 44 m) : l'herbe va jusqu'à leur pied
  float fade = 1.0 - smoothstep(41.0, 44.0, length(q));
  if (fade <= 0.0) discard;
  float far = smoothstep(6.0, 45.0, dc);
  float fp = dc * uCellWorld; // largeur d'une case au sol, en mètres

  // vent : brise qui roule en vagues dans le sens du vent, plus la rafale souris
  vec3 p3 = vec3(q.x, 0.3, q.y);
  float gust = gustAt(p3);
  vec3 gd;
  float e = min(mouseGust(p3, gd), 2.0);
  float along = dot(q, uBreezeDir);
  float wave = sin(along * 1.25 - uTime * 1.7 + vnoise(q * 0.35) * 5.0);
  float sway = ((gust - 0.65) * 0.5 + wave * 0.32) * clamp(uBreeze / 0.35, 0.0, 2.5) + e * 0.35;
  sway *= smoothstep(0.7, 1.6, length(q)); // au pied du tronc, l'herbe abritée ne bouge pas

  // prairie : des brins verticaux (' ! |), un par case au plus, ancrés au sol.
  // Premier plan : des touffes distinctes (taille, espacement et hauteur variables) sur un fond
  // d'herbe rase clairsemée ('), sans trou franc. Plus loin, les touffes passent sous la taille
  // d'une case : un semis de brins dont la hauteur suit les plaques (≈ 1,2 m) et les vagues du vent,
  // de plus en plus clairsemé, qui va jusqu'au pied des collines (aucune bande vide sous l'horizon).
  float tuft = vnoise(q * 0.85 + 3.1) * 0.6 + vnoise(q * 2.3 + 9.4) * 0.4;
  float blade = cellNoise(q, fp, 0.0);
  float lush = smoothstep(0.2, 0.8, vnoise(q * 0.16 + 21.0));   // zones plus ou moins fournies (≈ 6 m)

  // premier plan
  // grosses touffes espacées (herbes hautes) et petites touffes plus nombreuses
  vec2 big = tufts(q, 1.4, mix(0.45, 0.85, lush), vec2(0.3, 0.6), vec2(0.55, 1.0), 0.0);
  vec2 small = tufts(q, 0.75, mix(0.45, 0.85, lush), vec2(0.17, 0.32), vec2(0.3, 0.8), 57.0);
  vec2 tf = big.x * big.y >= small.x * small.y ? big : small;
  float Ituft = (0.45 + 0.45 * tf.y + 0.2 * sway) * tf.x;
  // herbe rase entre les touffes : brins courts isolés (bruit plus fin qu'une case : pas de traînées)
  float rase = smoothstep(0.58, 0.64, cellNoise(q, fp * 0.6, 13.0) + 0.08 * lush);
  float Inear = max(Ituft, (0.3 + 0.06 * sway) * rase);

  // lointain
  float dens = 0.4 * tuft + 0.6 * blade;
  float thr = mix(0.36, 0.6, smoothstep(14.0, 60.0, dc));
  float cover = smoothstep(thr, thr + 0.05, dens + 0.05 * sway);
  float Ifar = (0.36 + 0.32 * tuft + 0.2 * (blade - 0.5) + 0.32 * sway) * cover;

  float nearW = 1.0 - smoothstep(18.0, 30.0, dc);
  float light = (uAmbient + uKey * max(uLightDir.y, 0.0)) / 1.02;
  // la plaine lointaine reçoit la lumière du ciel comme les collines qu'elle porte : au crépuscule,
  // elle ne s'éteint pas avant elles (sinon une bande sombre les détacherait de nouveau)
  float lightG = mix(light, max(light, 0.85 * uSkyLight), smoothstep(14.0, 40.0, dc));
  float I = mix(Ifar, Inear, nearW) * lightG * uGrassGain;
  I *= mix(1.0, 0.75, far);

  // ombre portée de la couronne, et aplomb de la couronne (pour le tapis de pétales)
  float sh = 0.0, under = 0.0;
  for (int i = 0; i < ${MAX_LOBES}; i++) {
    if (i >= uLobeCount) break;
    vec4 L = uLobes[i];
    sh = max(sh, (1.0 - smoothstep(0.35, 1.05, length(q - L.xy) / L.z)) * L.w);
    vec4 C = uCrown[i];
    under = max(under, 1.0 - smoothstep(0.15, 1.1, length(q - C.xy) / C.z));
  }
  I *= 1.0 - 0.55 * sh;
  float rad = length(q);
  I *= mix(0.55, 1.0, smoothstep(0.2, 0.9, rad)); // pied de l'arbre plus sombre

  // pointes ocre : là où les brins sont hauts, et dans le creux des vagues
  float tip = cellNoise(q, fp, 41.0);
  float tone = smoothstep(0.56, 0.82, tip * 0.6 + mix(tuft, tf.y, nearW) * 0.4 + 0.15 * sway);

  // brins couchés par le vent : inclinaison à l'écran (le vent vu de côté penche les brins)
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  float side = dot(vec3(uBreezeDir.x, 0.0, uBreezeDir.y), camRight);
  float lean = clamp(sway * 1.3 * side + e * 0.6 * dot(gd, camRight), -1.2, 1.2);
  float leanW = smoothstep(0.35, 0.55, abs(lean)) * smoothstep(0.3, 0.6, tf.x) * nearW;
  float grassPat = smoothstep(0.3, 0.7, cellNoise(q, fp * 1.5, 77.0));

  // plaine lointaine : une matière à part, semis doux et chaud. Son motif est étiré le long du rayon
  // issu de l'arbre (ancré dans le monde, pas lié à la caméra) : vu de la vue de départ, il compense
  // l'écrasement de la perspective et casse les rangées horizontales. Étirement nul près du tronc.
  float plainW = smoothstep(17.0, 27.0, dc) * smoothstep(12.0, 18.0, r);
  float stretch = mix(1.0, 6.0, smoothstep(14.0, 26.0, r));
  float th = atan(q.y, q.x), th2 = atan(-q.y, -q.x);
  float seam = smoothstep(2.6, 3.0, abs(th)); // deux jeux d'angles fondus : aucune couture
  vec2 pA = vec2(r / (0.75 * stretch), th * r / 0.75), pB = vec2(r / (0.75 * stretch), th2 * r / 0.75 + 31.0);
  float pn = mix(vnoise(pA), vnoise(pB), seam) * 0.75 + mix(vnoise(pA * 1.7 + 5.1), vnoise(pB * 1.7 + 5.1), seam) * 0.25;
  float Iplain = (0.08 + 0.5 * smoothstep(0.25, 0.85, pn) + 0.06 * sway) * lightG * uGrassGain;
  // brume au pied des collines : une bande basse, très douce et morcelée (plaques ancrées au sol)
  float hazeW = smoothstep(32.0, 40.0, r) * smoothstep(0.25, 0.75, mix(vnoise(vec2(th * 4.0, r * 0.12) + 2.3), vnoise(vec2(th2 * 4.0, r * 0.12) + 7.7), seam));
  float Ihaze = (0.14 + 0.12 * pn) * mix(1.0, uSkyLight, 0.5) * uGrassGain;
  float aer = mix(0.3 * smoothstep(8.0, 30.0, dc), mix(0.2 + 0.3 * smoothstep(20.0, 40.0, r), 1.0, hazeW), plainW);

  // tapis de pétales tombés : dense sous la couronne, clairsemé vers son bord.
  // Le bruit est choisi à l'échelle de l'empreinte d'une case au sol DANS SA PLUS GRANDE DIMENSION (en vue rasante,
  // une case couvre au sol 4 à 5 fois plus en profondeur qu'en largeur) : rien de plus fin qu'une case, donc pas de
  // fourmillement quand la caméra tourne. Présence en fondu (pas de seuil dur) : la frontière se décide sur la moyenne.
  float fpMax = max(length(dFdx(q)), length(dFdy(q))) * (uCellWorld / uPixelWorld); // m par case, direction la plus étirée
  float pn5 = cellNoise(q, max(fp, fpMax * 0.8), 5.0) * 0.75 + vnoise(q * 1.3 + 2.2) * 0.25;
  float pc = uCarpet * pow(under, 1.1) * (0.6 + 0.4 * vnoise(q * 1.3 + 2.2));
  float thrC = 1.0 - 1.05 * pc;
  float carpetW = smoothstep(thrC - 0.05, thrC + 0.05, pn5);
  // intensité portée par la densité d'ensemble du tapis (lente dans l'espace), pas par le grain
  float Ip = (0.56 + 0.3 * smoothstep(0.25, 0.85, pc)) * mix(0.9, 1.0, light) * (1.0 - 0.2 * sh);
  float carpetPat = smoothstep(0.3, 0.7, cellNoise(q, max(fp, fpMax) * 1.5, 91.0));
  asciiExtra(vec2(sin(lean), cos(lean)), leanW * (1.0 - plainW) * (1.0 - carpetW), mix(mix(grassPat, smoothstep(0.3, 0.7, pn), plainW), carpetPat, carpetW), aer * (1.0 - carpetW));
  float Iall = mix(I, mix(Iplain, Ihaze, hazeW), plainW);
  float toneAll = mix(tone, smoothstep(0.55, 0.85, pn), plainW);
  Iall = mix(Iall, Ip, carpetW);
  toneAll = mix(toneAll, smoothstep(0.6, 0.9, pn5) * 0.5, carpetW);
  float g = 1.0 - carpetW;
  asciiOutX(Iall, toneAll, vec4(0.0, 0.0, g * (1.0 - plainW), 0.0), vec4(0.0, carpetW, g * plainW * (1.0 - hazeW), g * plainW * hazeW), fade, 0.0);
}`;

export function createGround(U, { decor = 1 } = {}) {
  const geo = new THREE.CircleGeometry(GROUND_RADIUS, 128, 0, Math.PI * 2);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    ...U,
    uLobes: { value: Array.from({ length: MAX_LOBES }, () => new THREE.Vector4()) },
    uCrown: { value: Array.from({ length: MAX_LOBES }, () => new THREE.Vector4()) },
    uLobeCount: { value: 0 },
    uCarpet: { value: 0.3 },
    uGrassGain: { value: decor },
    uSkyLight: { value: 1 },
  };
  const mesh = new THREE.Mesh(geo, asciiShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms }));
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    /** Projette les lobes de la couronne au sol selon la direction de la lumière. */
    setShadow(lobes, lightDir) {
      const ly = Math.max(0.25, lightDir.y);
      const n = Math.min(MAX_LOBES, lobes ? lobes.length : 0);
      for (let i = 0; i < n; i++) {
        const l = lobes[i];
        const x = l.c[0] - (lightDir.x / ly) * l.c[1];
        const z = l.c[2] - (lightDir.z / ly) * l.c[1];
        const r = Math.max(l.r[0], l.r[2]);
        uniforms.uLobes.value[i].set(x, z, r * 1.05, 0.9);
        uniforms.uCrown.value[i].set(l.c[0], l.c[2], r, 1);
      }
      uniforms.uLobeCount.value = n;
    },
    setCarpet(v) { uniforms.uCarpet.value = v; },
    /** Lumière du ciel reçue par la plaine lointaine (comme le paysage). */
    setSkyLight(v) { uniforms.uSkyLight.value = v; },
  };
}
