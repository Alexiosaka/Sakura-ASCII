// Contrat entre une scène 3D et la traduction ASCII.
// Tout matériau rendu dans la passe ASCII écrit six sorties :
//   0 : (intensité 0–1, ton 0–1, éclat 0–1, couverture 0–1)
//   1 : poids des catégories 0–3 (palette), multipliés par la couverture
//   2 : particules orientées (poids, cos 2θ, sin 2θ, « de face », ou 2 = posée à plat) ; zéro sinon
//   3 : poids des catégories 4–7, multipliés par la couverture
//   4 : extra (force du trait × cos 2θ, × sin 2θ, motif 0–1, perspective aérienne 0–1), × couverture
//   5 : poids des catégories 8–11, multipliés par la couverture
// asciiOut*() remplissent toutes ces sorties correctement (une sortie non écrite serait indéfinie).
// L'extra se règle AVANT l'appel, avec asciiExtra() ; sans appel, il vaut zéro (pas de trait, motif 0, proche).
import * as THREE from 'three';

export const ASCII_OUTPUT_GLSL = /* glsl */ `
layout(location = 0) out highp vec4 asciiData;
layout(location = 1) out highp vec4 asciiCat;
layout(location = 2) out highp vec4 asciiOriented;
layout(location = 3) out highp vec4 asciiCat2;
layout(location = 4) out highp vec4 asciiExtraOut;
layout(location = 5) out highp vec4 asciiCat3;
vec4 asciiX = vec4(0.0);
// Trait orienté (direction de l'axe à l'écran, en pixels ; force 0–1 : 1 = c'est un trait),
// motif ancré dans la scène (0–1, choisit la variante de glyphe) et perspective aérienne (0 proche, 1 lointain).
void asciiExtra(vec2 screenDir, float lineStrength, float pattern, float aerial) {
  float a = atan(screenDir.y, screenDir.x);
  asciiX = vec4(vec2(cos(2.0 * a), sin(2.0 * a)) * lineStrength, pattern, aerial);
}
// forme complète : catégories 0–3 (catA), 4–7 (catB), 8–11 (catC), éclat (halo bref, 0–1)
void asciiOutX3(float intensity, float tone, vec4 catA, vec4 catB, vec4 catC, float coverage, float flash) {
  asciiData = vec4(max(intensity, 0.0), tone, flash, coverage);
  asciiCat = catA * coverage;
  asciiCat2 = catB * coverage;
  asciiCat3 = catC * coverage;
  asciiOriented = vec4(0.0);
  asciiExtraOut = asciiX * coverage;
}
void asciiOutX(float intensity, float tone, vec4 catA, vec4 catB, float coverage, float flash) {
  asciiOutX3(intensity, tone, catA, catB, vec4(0.0), coverage, flash);
}
void asciiOut(float intensity, float tone, vec4 category, float coverage) {
  asciiOutX3(intensity, tone, category, vec4(0.0), vec4(0.0), coverage, 0.0);
}
// catégorie donnée par son indice (0–11)
void asciiOutCat(float intensity, float tone, int cat, float coverage) {
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
  if (cat < 4) a[cat] = 1.0; else if (cat < 8) b[cat - 4] = 1.0; else c[cat - 8] = 1.0;
  asciiOutX3(intensity, tone, a, b, c, coverage, 0.0);
}
// screenDir : direction de l'axe long à l'écran (pixels) ; face : 1 = vu de face, 0 = de profil,
// 2 = pétale posé à plat au sol (glyphes plats)
void asciiOutOriented(float intensity, float tone, vec4 category, vec2 screenDir, float face, float coverage) {
  asciiData = vec4(max(intensity, 0.0), tone, 0.0, coverage);
  asciiCat = category * coverage;
  asciiCat2 = vec4(0.0);
  asciiCat3 = vec4(0.0);
  float a = atan(screenDir.y, screenDir.x);
  asciiOriented = vec4(1.0, cos(2.0 * a), sin(2.0 * a), face) * coverage;
  asciiExtraOut = asciiX * coverage;
}`;

/** ShaderMaterial GLSL3 branché sur la passe ASCII (le fragment peut appeler asciiOut). */
export function asciiShaderMaterial({ vertexShader, fragmentShader, uniforms, ...rest }) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader: ASCII_OUTPUT_GLSL + '\n' + fragmentShader,
    uniforms,
    ...rest,
  });
}
