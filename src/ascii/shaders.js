// Shaders des passes de traduction ASCII. Aucun lien avec la scène : seules les
// quatre sorties décrites dans asciiMaterial.js font le contrat.

export const CATS = 8;              // catégories de couleur (deux vec4)
export const MAX_LEVELS = 16;       // paliers par catégorie
export const MAX_VARIANTS = 8;      // variantes de glyphes par palier
export const ORIENTED_GLYPHS = 10;  // 6 en vol + 4 posés à plat

export const FULLSCREEN_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const HASH_GLSL = /* glsl */ `
// variante fixe par case : aucun aléatoire dans le temps
float cellHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

// Passe 1 : moyenne pondérée (tente) des sous-échantillons de chaque case.
// Le débord d'un sous-pixel sur les cases voisines adoucit les transitions quand un objet glisse.
export const DOWNSAMPLE_FRAG = /* glsl */ `
uniform sampler2D tData;
uniform sampler2D tCat;
uniform sampler2D tOriented;
uniform sampler2D tCat2;
uniform int uSS;
uniform ivec2 uSrcSize;
layout(location = 0) out highp vec4 oData;
layout(location = 1) out highp vec4 oCat;
layout(location = 2) out highp vec4 oOriented;
layout(location = 3) out highp vec4 oCat2;
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  ivec2 base = cell * uSS;
  vec4 d = vec4(0.0);
  vec4 c = vec4(0.0);
  vec4 c2 = vec4(0.0);
  vec4 o = vec4(0.0);
  float wsum = 0.0;
  for (int j = -1; j <= 4; j++) {
    if (j > uSS) break;
    for (int i = -1; i <= 4; i++) {
      if (i > uSS) break;
      float wx = (i < 0 || i == uSS) ? 0.3 : 1.0;
      float wy = (j < 0 || j == uSS) ? 0.3 : 1.0;
      float w = wx * wy;
      ivec2 q = clamp(base + ivec2(i, j), ivec2(0), uSrcSize - 1);
      vec4 sd = texelFetch(tData, q, 0);
      // R = intensité, G = ton, B = éclat, A = couverture : on prémultiplie par la couverture
      d += w * vec4(sd.r * sd.a, sd.g * sd.a, sd.b * sd.a, sd.a);
      c += w * texelFetch(tCat, q, 0);
      c2 += w * texelFetch(tCat2, q, 0);
      o += w * texelFetch(tOriented, q, 0);
      wsum += w;
    }
  }
  d /= wsum; c /= wsum; c2 /= wsum; o /= wsum;
  float tone = d.a > 1e-4 ? d.g / d.a : 0.0;
  oData = vec4(d.r, tone, d.b, d.a);
  oCat = c;
  oOriented = o;
  oCat2 = c2;
}`;

// Passe 2 : catégorie dominante, palier de densité (rampe propre à la catégorie) avec hystérésis,
// glyphes orientés des pétales.
// Sortie 0 : (palier, catégorie, intensité, glyphe orienté ou -1)  Sortie 1 : (ton, couverture, éclat)
export const STATE_FRAG = /* glsl */ `
uniform sampler2D tData;
uniform sampler2D tCat;
uniform sampler2D tCat2;
uniform sampler2D tOriented;
uniform sampler2D tPrev;
uniform ivec2 uGrid;
uniform float uLevels[${CATS}];
uniform float uExpo[${CATS}];
uniform float uHyst;
uniform float uExposure;
uniform float uGamma;
uniform float uReset;
uniform vec4 uPrioA;
uniform vec4 uPrioB;
uniform float uOrientedCategory;
uniform float uOrientedDominance;
uniform float uOrientedMinCov;
uniform float uOrientedMinI;
uniform float uOrientedCrowd;
uniform vec4 uOccA; // catégories qui masquent une particule orientée (1) ou qu'elle recouvre (0, ex. le sol)
uniform vec4 uOccB;
layout(location = 0) out highp vec4 oState;
layout(location = 1) out highp vec4 oAux;
${HASH_GLSL}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(tData, cell, 0);
  vec4 c = texelFetch(tCat, cell, 0);
  vec4 c2 = texelFetch(tCat2, cell, 0);
  vec4 o = texelFetch(tOriented, cell, 0);
  vec4 prev = texelFetch(tPrev, cell, 0);
  bool hasPrev = uReset < 0.5;
  int oc = int(uOrientedCategory + 0.5);

  // catégorie dominante (avec priorité), et on garde la précédente si elle reste proche
  vec4 sA = c * uPrioA;
  vec4 sB = c2 * uPrioB;
  sA[oc] += o.x * 0.7; // une particule teinte sa case même quand elle ne domine pas
  int cat = 0; float best = sA.x;
  for (int k = 1; k < 4; k++) if (sA[k] > best) { cat = k; best = sA[k]; }
  for (int k = 0; k < 4; k++) if (sB[k] > best) { cat = k + 4; best = sB[k]; }
  int pc = int(prev.y + 0.5);
  if (hasPrev) {
    float ps = pc < 4 ? sA[pc] : sB[pc - 4];
    if (ps > 0.0 && ps >= best * 0.8) cat = pc;
  }

  float I = clamp(pow(max(d.r * uExposure * uExpo[cat], 0.0), uGamma), 0.0, 1.0);
  // palier avec hystérésis : on ne quitte un palier que si l'on s'en éloigne nettement
  float levels = uLevels[cat];
  float raw = I * levels;
  float lvl = min(floor(raw), levels - 1.0);
  if (hasPrev && prev.w < 0.0 && pc == cat) {
    float pl = prev.x;
    if (abs(raw - (pl + 0.5)) < 0.5 + uHyst) lvl = min(pl, levels - 1.0);
  }

  float outI = I;
  float glyph = -1.0;
  float ow = o.x;
  // ce qui masque la particule dans la case : catégories « occultantes », sans la particule elle-même
  float occ = max(0.0, dot(c, uOccA) + dot(c2, uOccB) - ow * uOccA[oc]);
  if (ow > uOrientedMinCov && ow >= uOrientedDominance * occ) {
    // densité locale de particules orientées : on les atténue quand elles s'entassent
    float crowd = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        ivec2 q = clamp(cell + ivec2(i, j), ivec2(0), uGrid - 1);
        crowd += texelFetch(tOriented, q, 0).x;
      }
    }
    float att = 1.0 / (1.0 + max(0.0, crowd - uOrientedCrowd) * 1.3);
    float pI = d.a > 1e-4 ? d.r / d.a : 0.0;
    float pOut = clamp(pI * att * smoothstep(uOrientedMinCov, uOrientedMinCov * 2.5, ow), 0.0, 1.0);
    // un pétale trop pâle n'est pas dessiné du tout : jamais de pétale fantôme grisâtre
    if (pOut >= uOrientedMinI) {
      float face = o.w / ow;
      if (face > 1.5) {
        // posé à plat : glyphe plat, choisi une fois pour toutes par case
        glyph = 6.0 + min(floor(cellHash(vec2(cell) + 17.0) * 4.0), 3.0);
      } else {
        vec2 cs = o.yz / ow;
        float a = 0.5 * atan(cs.y, cs.x) / 3.14159265; // -0.5..0.5, 0 = horizontal
        float bin = mod(floor(a * 4.0 + 0.5), 4.0);    // 0 horizontal, 1 montante, 2 verticale, 3 descendante
        glyph = bin < 0.5 ? 0.0 : (bin < 1.5 ? 3.0 : (bin < 2.5 ? 2.0 : 1.0));
        if (face > 0.74) glyph = 5.0;
        else if (face > 0.5) glyph = 4.0;
      }
      outI = pOut;
      cat = oc;
      lvl = 0.0;
    }
  }

  oState = vec4(lvl, float(cat), outI, glyph);
  oAux = vec4(d.y, d.a, d.a > 1e-4 ? d.z / d.a : 0.0, 0.0);
}`;

// Couleur d'une case : deux teintes par catégorie mélangées par le ton, un gain, un plancher
// de luminosité, puis (en partie, selon la catégorie) la teinte de l'éclairage.
export const PALETTE_GLSL = /* glsl */ `
uniform vec3 uCatA[${CATS}];
uniform vec3 uCatB[${CATS}];
uniform float uGain[${CATS}];
uniform float uDim[${CATS}];
uniform float uTintAmt[${CATS}];
uniform vec3 uTint;
vec3 cellColor(int cat, float tone, float I) {
  vec3 col = mix(uCatA[cat], uCatB[cat], clamp(tone, 0.0, 1.0)) * uGain[cat];
  col *= mix(uDim[cat], 1.0, I);
  return mix(col, col * uTint, uTintAmt[cat]);
}
// pétale isolé : toujours rose franc (jamais assombri vers le gris), un peu plus sombre posé au sol
vec3 petalColor(float tone, float I, bool lying) {
  vec3 col = mix(uCatA[0], uCatB[0], clamp(tone, 0.0, 1.0)) * mix(0.86, 1.0, I) * (lying ? 0.92 : 1.0);
  return mix(col, col * uTint, uTintAmt[0]);
}`;

// Halo : source calculée à la volée + flou horizontal (à la résolution des cases)
export const GLOW_H_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tAux;
uniform ivec2 uGrid;
uniform float uLevels[${CATS}];
uniform float uGlowW[${CATS}];
uniform float uFlashGlow;
${PALETTE_GLSL}
layout(location = 0) out highp vec4 oColor;
vec3 src(ivec2 c) {
  c = clamp(c, ivec2(0), uGrid - 1);
  vec4 st = texelFetch(tState, c, 0);
  vec4 aux = texelFetch(tAux, c, 0);
  int cat = int(st.y + 0.5);
  vec3 s = vec3(0.0);
  if (st.w >= 0.0) s = petalColor(aux.x, st.z, st.w > 5.5) * 0.6 * uGlowW[0];
  else if (st.x > 0.0) s = cellColor(cat, aux.x, st.z) * (st.x / max(uLevels[cat] - 1.0, 1.0)) * uGlowW[cat];
  // éclat bref (éclosion au clic) : un halo rose qui s'ajoute puis s'éteint
  return s + mix(uCatA[0], uCatB[0], 0.3) * aux.z * uFlashGlow;
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec3 s = src(c) * 0.2;
  s += (src(c + ivec2(1, 0)) + src(c - ivec2(1, 0))) * 0.17;
  s += (src(c + ivec2(2, 0)) + src(c - ivec2(2, 0))) * 0.12;
  s += (src(c + ivec2(3, 0)) + src(c - ivec2(3, 0))) * 0.07;
  s += (src(c + ivec2(4, 0)) + src(c - ivec2(4, 0))) * 0.04;
  oColor = vec4(s, 1.0);
}`;

export const GLOW_V_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform ivec2 uGrid;
layout(location = 0) out highp vec4 oColor;
vec3 at(ivec2 c) { return texelFetch(tSrc, clamp(c, ivec2(0), uGrid - 1), 0).rgb; }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec3 s = at(c) * 0.3;
  s += (at(c + ivec2(0, 1)) + at(c - ivec2(0, 1))) * 0.22;
  s += (at(c + ivec2(0, 2)) + at(c - ivec2(0, 2))) * 0.1;
  s += (at(c + ivec2(0, 3)) + at(c - ivec2(0, 3))) * 0.03;
  oColor = vec4(s, 1.0);
}`;

// Table des rampes : texture (MAX_VARIANTS × CATS·MAX_LEVELS) ; R = indice du glyphe dans l'atlas,
// G (colonne 0) = nombre de variantes du palier.
const GLYPH_PICK_GLSL = /* glsl */ `
uniform sampler2D tRamp;
uniform float uOrientedGlyph[${ORIENTED_GLYPHS}];
${HASH_GLSL}
float pickGlyph(vec4 st, ivec2 cell) {
  float g = -1.0;
  if (st.w >= 0.0) {
    g = uOrientedGlyph[int(st.w + 0.5)];
  } else {
    int l = int(st.x + 0.5);
    if (l > 0) {
      int row = int(st.y + 0.5) * ${MAX_LEVELS} + l;
      float n = texelFetch(tRamp, ivec2(0, row), 0).g;
      int k = int(min(floor(cellHash(vec2(cell)) * n), n - 1.0));
      g = texelFetch(tRamp, ivec2(k, row), 0).r;
    }
  }
  return g;
}`;

// Passe finale : fond (avec lueur basse à l'horizon), halo additif, glyphes nets à la résolution de l'écran.
export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tAux;
uniform sampler2D tGlow;
uniform sampler2D tAtlas;
uniform ivec2 uCellPx;
uniform ivec2 uOffsetPx;
uniform ivec2 uGrid;
uniform vec3 uBg;
uniform float uGlow;
uniform float uFlashGain;
uniform mat4 uInvVP;
uniform vec3 uCamPos;
uniform vec3 uHzColor; // couleur (et force) de la lueur d'horizon
uniform vec3 uHzDir;   // direction de l'astre qui l'allume
${PALETTE_GLSL}
${GLYPH_PICK_GLSL}
layout(location = 0) out highp vec4 oColor;
vec3 background(vec2 uv) {
  vec4 w = uInvVP * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(w.xyz / w.w - uCamPos);
  float el = dir.y;
  // bande basse : forte juste au-dessus de l'horizon, s'éteint vers le haut et sous l'horizon
  float band = exp(-max(el + 0.01, 0.0) / 0.075) * smoothstep(-0.16, -0.01, el);
  vec2 h = dir.xz / max(length(dir.xz), 1e-4);
  vec2 s = uHzDir.xz / max(length(uHzDir.xz), 1e-4);
  float side = 0.3 + 0.7 * pow(0.5 + 0.5 * dot(h, s), 2.0);
  return uBg + uHzColor * band * side;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy) - uOffsetPx;
  vec2 cellF = (vec2(px) + 0.5) / vec2(uCellPx);
  vec2 uv = cellF / vec2(uGrid);
  vec3 col = background(clamp(uv, 0.0, 1.0)) + texture(tGlow, uv).rgb * uGlow;
  ivec2 size = uGrid * uCellPx;
  if (px.x >= 0 && px.y >= 0 && px.x < size.x && px.y < size.y) {
    ivec2 cell = px / uCellPx;
    ivec2 inPx = px - cell * uCellPx;
    vec4 st = texelFetch(tState, cell, 0);
    float g = pickGlyph(st, cell);
    if (g >= 0.0) {
      float a = texelFetch(tAtlas, ivec2(int(g + 0.5) * uCellPx.x + inPx.x, inPx.y), 0).r;
      if (a > 0.0) {
        vec4 aux = texelFetch(tAux, cell, 0);
        vec3 gc = st.w >= 0.0 ? petalColor(aux.x, st.z, st.w > 5.5) : cellColor(int(st.y + 0.5), aux.x, st.z);
        col += a * gc * (1.0 + aux.z * uFlashGain);
      }
    }
  }
  oColor = vec4(col, 1.0);
}`;

// Sonde de test : indice de glyphe (+1) et catégorie par case, en octets lisibles.
// uMode 1 : couleur réelle du glyphe (même calcul que la passe finale), pour vérifier les couleurs.
export const PROBE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tAux;
uniform int uMode;
${PALETTE_GLSL}
${GLYPH_PICK_GLSL}
layout(location = 0) out highp vec4 oColor;
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 st = texelFetch(tState, cell, 0);
  float g = pickGlyph(st, cell);
  if (uMode == 1) {
    vec4 aux = texelFetch(tAux, cell, 0);
    vec3 gc = g < 0.0 ? vec3(0.0) : st.w >= 0.0 ? petalColor(aux.x, st.z, st.w > 5.5) : cellColor(int(st.y + 0.5), aux.x, st.z);
    oColor = vec4(clamp(gc, 0.0, 1.0), 1.0);
  } else {
    oColor = vec4((g + 1.0) / 255.0, st.y / 255.0, (st.w + 1.0) / 255.0, 1.0);
  }
}`;
