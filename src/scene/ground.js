// Sol : prairie qui ondule au vent, pointes ocre, ombre portée de la couronne, tapis de pétales
// tombés sous l'arbre. Au premier plan, un fond d'herbe rase (les touffes sont de vrais brins, grass.js) ;
// plus loin, un semis de brins qui va jusqu'au pied des collines (anneau de 44 m) : les reliefs sont posés dessus.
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
// même bruit, étiré le long du rayon issu de l'arbre (la caméra tourne autour de lui : ce rayon suit à peu près la
// ligne de vue). En vue rasante, une case couvre au sol bien plus en profondeur qu'en largeur : sans étirement, le
// bruit ferait moins d'une case de haut à l'écran et crépiterait en rotation. Ancré dans le monde (pas de caméra).
float cellNoiseR(vec2 q, float fp, float salt) {
  float L = log2(max(fp, 0.02) / 0.04);
  float l0 = floor(L), t = L - l0;
  float s0 = 0.04 * exp2(l0) * 1.5;
  float r = length(q);
  float k = mix(1.5, 4.5, smoothstep(6.0, 30.0, r));
  float th = atan(q.y, q.x), th2 = atan(-q.y, -q.x);
  float seam = smoothstep(2.6, 3.0, abs(th)); // deux jeux d'angles fondus : aucune couture
  vec2 a = vec2(r / k, th * r), b = vec2(r / k, th2 * r + 31.0);
  float n0 = mix(vnoise(a / s0 + l0 * 17.3 + salt), vnoise(b / s0 + l0 * 17.3 + salt), seam);
  float n1 = mix(vnoise(a / (s0 * 2.0) + (l0 + 1.0) * 17.3 + salt), vnoise(b / (s0 * 2.0) + (l0 + 1.0) * 17.3 + salt), seam);
  return mix(n0, n1, t);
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
  float blade = cellNoiseR(q, fp, 0.0);
  float lush = smoothstep(0.2, 0.8, vnoise(q * 0.16 + 21.0));   // zones plus ou moins fournies (≈ 6 m)

  // premier plan : les touffes sont de vrais brins (grass.js) ; le sol ne garde que l'herbe rase entre eux
  vec2 tf = vec2(0.0);
  float Ituft = 0.0;
  // herbe rase entre les touffes : brins courts isolés (bruit plus fin qu'une case : pas de traînées)
  float rase = smoothstep(0.58, 0.64, cellNoiseR(q, fp * 0.6, 13.0) + 0.08 * lush);
  float Inear = max(Ituft, (0.3 + 0.06 * sway) * rase);

  // lointain
  float dens = 0.4 * tuft + 0.6 * blade;
  float thr = mix(0.5, 0.64, smoothstep(14.0, 60.0, dc)); // semis clairsemé : jamais un aplat (qui se lirait en rangées)
  float cover = smoothstep(thr, thr + 0.05, dens + 0.05 * sway);
  float Ifar = (0.36 + 0.32 * tuft + 0.2 * (blade - 0.5) + 0.32 * sway) * cover;

  float nearW = 1.0 - smoothstep(12.0, 22.0, dc); // le semis lointain prend le relais des brins (grass.js) dès 12 m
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
  float tip = cellNoiseR(q, fp, 41.0);
  float tone = smoothstep(0.56, 0.82, tip * 0.6 + mix(tuft, tf.y, nearW) * 0.4 + 0.15 * sway);

  // brins couchés par le vent : inclinaison à l'écran (le vent vu de côté penche les brins)
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  float side = dot(vec3(uBreezeDir.x, 0.0, uBreezeDir.y), camRight);
  float lean = clamp(sway * 1.3 * side + e * 0.6 * dot(gd, camRight), -1.2, 1.2);
  float leanW = smoothstep(0.35, 0.55, abs(lean)) * smoothstep(0.3, 0.6, tf.x) * nearW;
  float grassPat = smoothstep(0.3, 0.7, cellNoiseR(q, fp * 3.0, 77.0)); // variantes à ~3 cases : stables en rotation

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
  // la nuit, la lumière baisse l'intensité de la plaine en plein sur le seuil du premier palier (vide | point) :
  // des points épars s'allumaient et s'éteignaient. On la sort de cette zone : un point franc (≈ 0,42, au milieu
  // du premier palier) là où le motif ancré dépasse un seuil à bord net, rien ailleurs (≈ 0,05) ; la nuit se lit
  // dans la couleur (teinte de l'éclairage), plus dans le choix du palier. (Essayé à toute heure : pire de jour et
  // au couchant, les cases au bord du motif retombent entre les deux.)
  float nightP = smoothstep(0.85, 0.6, uSkyLight);
  float Inight = mix(0.05, 0.42, smoothstep(0.6, 0.64, pn)) * uGrassGain;
  Iplain = mix(Iplain, Inight, nightP);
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
  Iall = mix(Iall, Ip, smoothstep(0.15, 0.45, carpetW)); // une case que le tapis emporte prend son intensité : jamais de case de tapis vide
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
