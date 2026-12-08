// Shaders des passes de traduction ASCII. Aucun lien avec la scène : seules les
// six sorties décrites dans asciiMaterial.js font le contrat (plus, en option, la fonction de ciel
// skyColor(dir) que la scène fournit pour la passe ciel).

export const CATS = 12;             // catégories de couleur (trois vec4)
export const MAX_LEVELS = 24;       // paliers par catégorie
export const MAX_VARIANTS = 8;      // variantes de glyphes par palier
export const ORIENTED_GLYPHS = 10;  // pétales : 6 en vol + 4 posés à plat
export const CONTOUR_GLYPHS = 8;    // contour de la couronne : haut, haut-droite, droite… haut-gauche

export const FULLSCREEN_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const HASH_GLSL = /* glsl */ `
// tirage fixe par case : aucun aléatoire dans le temps
float cellHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

// Passe 1 : moyenne pondérée (tente) des sous-échantillons de chaque case.
// Le débord d'un sous-pixel sur les cases voisines adoucit les transitions quand un objet glisse.
// En plus : barycentre de la couverture des fleurs et de la couverture totale dans la case
// (sous-échantillons du cœur seulement), qui donne la direction d'un bord à travers la case.
export const DOWNSAMPLE_FRAG = /* glsl */ `
uniform sampler2D tData;
uniform sampler2D tCat;
uniform sampler2D tOriented;
uniform sampler2D tCat2;
uniform sampler2D tExtra;
uniform sampler2D tCat3;
uniform int uSS;
uniform ivec2 uSrcSize;
layout(location = 0) out highp vec4 oData;
layout(location = 1) out highp vec4 oCat;
layout(location = 2) out highp vec4 oOriented;
layout(location = 3) out highp vec4 oCat2;
layout(location = 4) out highp vec4 oExtra;
layout(location = 5) out highp vec4 oMoment;
layout(location = 6) out highp vec4 oCat3;
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  ivec2 base = cell * uSS;
  vec4 d = vec4(0.0);
  vec4 c = vec4(0.0);
  vec4 c2 = vec4(0.0);
  vec4 c3 = vec4(0.0);
  vec4 o = vec4(0.0);
  vec4 e = vec4(0.0);
  vec4 m = vec4(0.0);
  float wsum = 0.0, msum = 0.0;
  float fss = float(uSS);
  for (int j = -1; j <= 4; j++) {
    if (j > uSS) break;
    for (int i = -1; i <= 4; i++) {
      if (i > uSS) break;
      float wx = (i < 0 || i == uSS) ? 0.3 : 1.0;
      float wy = (j < 0 || j == uSS) ? 0.3 : 1.0;
      float w = wx * wy;
      ivec2 q = clamp(base + ivec2(i, j), ivec2(0), uSrcSize - 1);
      vec4 sd = texelFetch(tData, q, 0);
      vec4 sc = texelFetch(tCat, q, 0);
      // R = intensité, G = ton, B = éclat, A = couverture : on prémultiplie par la couverture
      d += w * vec4(sd.r * sd.a, sd.g * sd.a, sd.b * sd.a, sd.a);
      c += w * sc;
      c2 += w * texelFetch(tCat2, q, 0);
      c3 += w * texelFetch(tCat3, q, 0);
      o += w * texelFetch(tOriented, q, 0);
      e += w * texelFetch(tExtra, q, 0);
      wsum += w;
      if (i >= 0 && j >= 0 && i < uSS && j < uSS) {
        vec2 off = (vec2(float(i), float(j)) + 0.5) / fss - 0.5;
        m += vec4(off * sc.x, off * sd.a);
        msum += 1.0;
      }
    }
  }
  d /= wsum; c /= wsum; c2 /= wsum; c3 /= wsum; o /= wsum; e /= wsum;
  float tone = d.a > 1e-4 ? d.g / d.a : 0.0;
  oData = vec4(d.r, tone, d.b, d.a);
  oCat = c;
  oOriented = o;
  oCat2 = c2;
  // trait : reste prémultiplié (force × couverture) ; motif et perspective : moyennes vraies
  oExtra = vec4(e.xy, d.a > 1e-4 ? e.z / d.a : 0.0, d.a > 1e-4 ? e.w / d.a : 0.0);
  oMoment = m / msum;
  oCat3 = c3;
}`;

// Passe 2 : catégorie dominante, palier de sa rampe (choisi par l'encre mesurée des glyphes,
// avec hystérésis), trait orienté ou contour, variante ancrée dans la scène, pétales.
// Sortie 0 : (palier, catégorie, intensité, glyphe spécial : -1 aucun, 0–9 pétale, 100 + n glyphe n de l'atlas)
// Sortie 1 : (ton, couverture, éclat, perspective aérienne)
// Sortie 2 : (variante, classe d'angle ou secteur de contour, mode : 0 rampe / 1 trait / 2 contour,
//            couverture « solide » : tout sauf lumières du ciel, nuages et pétales en vol → masque du ciel)
export const STATE_FRAG = /* glsl */ `
uniform sampler2D tData;
uniform sampler2D tCat;
uniform sampler2D tCat2;
uniform sampler2D tCat3;
uniform sampler2D tOriented;
uniform sampler2D tExtra;
uniform sampler2D tMoment;
uniform sampler2D tPrev;
uniform sampler2D tPrev2;
uniform sampler2D tRamp;
uniform ivec2 uGrid;
uniform float uLevels[${CATS}];
uniform float uExpo[${CATS}];
uniform float uHyst;
uniform float uHystK[${CATS}];        // hystérésis par famille (multiplicateur)
uniform float uHystAbs;
uniform float uExposure;
uniform float uGamma;
uniform float uReset;
uniform vec4 uPrioA;
uniform vec4 uPrioB;
uniform vec4 uPrioC;
uniform float uOrientedCategory;
uniform float uOrientedDominance;
uniform float uOrientedMinCov;
uniform float uOrientedMinI;
uniform float uOrientedCrowd;
uniform vec4 uOccA; // catégories qui masquent une particule orientée (1) ou qu'elle recouvre (0, ex. le sol)
uniform vec4 uOccB;
uniform vec4 uOccC;
uniform float uFamGlyph[${CATS * 4}]; // traits par famille [horizontal, \\, |, /] (indice d'atlas, -1 = rampe)
uniform float uLineCov[${CATS}];      // un trait remplace la rampe sous cette couverture de la famille
uniform float uLineMin;               // force minimale d'un trait
uniform float uLineMinK[${CATS}];     // par famille (multiplicateur) : un brin d'herbe qui ne couvre qu'une partie de sa case reste un trait
uniform float uContour[${CONTOUR_GLYPHS}];
uniform float uAerial;                // force de la perspective aérienne
uniform float uHazeI;                 // intensité vers laquelle tend le lointain
uniform float uDenoise;               // part d'une petite variation d'intensité gardée à chaque image (1 = aucun lissage)
layout(location = 0) out highp vec4 oState;
layout(location = 1) out highp vec4 oAux;
layout(location = 2) out highp vec4 oState2;
${HASH_GLSL}
float inkAt(int cat, int l) { return texelFetch(tRamp, ivec2(0, cat * ${MAX_LEVELS} + l), 0).b; }
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(tData, cell, 0);
  vec4 c = texelFetch(tCat, cell, 0);
  vec4 c2 = texelFetch(tCat2, cell, 0);
  vec4 c3 = texelFetch(tCat3, cell, 0);
  vec4 o = texelFetch(tOriented, cell, 0);
  vec4 e = texelFetch(tExtra, cell, 0);
  vec4 m = texelFetch(tMoment, cell, 0);
  vec4 prev = texelFetch(tPrev, cell, 0);
  vec4 prev2 = texelFetch(tPrev2, cell, 0);
  bool hasPrev = uReset < 0.5;
  int oc = int(uOrientedCategory + 0.5);

  // catégorie dominante (avec priorité), et on garde la précédente si elle reste proche
  vec4 sA = c * uPrioA;
  vec4 sB = c2 * uPrioB;
  vec4 sC = c3 * uPrioC;
  sA[oc] += o.x * 0.7; // une particule teinte sa case même quand elle ne domine pas
  int cat = 0; float best = sA.x;
  for (int k = 1; k < 4; k++) if (sA[k] > best) { cat = k; best = sA[k]; }
  for (int k = 0; k < 4; k++) if (sB[k] > best) { cat = k + 4; best = sB[k]; }
  for (int k = 0; k < 4; k++) if (sC[k] > best) { cat = k + 8; best = sC[k]; }
  int pc = int(prev.y + 0.5);
  if (hasPrev) {
    float ps = pc < 4 ? sA[pc] : (pc < 8 ? sB[pc - 4] : sC[pc - 8]);
    // une case de fleurs le reste tant qu'il y reste un peu de fleur (bord de la couronne qui se balance au vent)
    if (ps > 0.0 && (ps >= best * 0.7 || (pc == 0 && c.x > 0.1))) cat = pc;
  }
  // la case précédente était dessinée par la même famille (rampe, trait ou contour : pas un pétale)
  bool prevSame = hasPrev && pc == cat && (prev.w < 0.0 || prev.w >= 99.0);

  // perspective aérienne : le lointain se resserre vers une intensité de brume (moins de contraste)
  float aer = clamp(e.w * uAerial, 0.0, 1.0);
  float I = clamp(pow(max(d.r * uExposure * uExpo[cat], 0.0), uGamma), 0.0, 1.0);
  I = mix(I, uHazeI, aer * 0.4);
  // débruitage temporel : une petite variation d'une image à l'autre (sous-échantillons d'un rameau qui
  // oscille d'un demi-pixel) est lissée ; un vrai changement (mouvement, lumière) passe tel quel
  if (prevSame) {
    float dI = I - prev.z;
    I = mix(prev.z + dI * uDenoise, I, smoothstep(0.06, 0.16, abs(dI)));
  }

  // palier : le glyphe dont l'encre (rangée, normalisée) est la plus proche de l'intensité ;
  // on ne quitte un palier que si l'on sort nettement de sa plage (hystérésis en unités d'encre)
  int L = int(uLevels[cat] + 0.5);
  int lvl = 0;
  for (int l = 1; l < ${MAX_LEVELS}; l++) {
    if (l >= L) break;
    if (I >= 0.5 * (inkAt(cat, l - 1) + inkAt(cat, l))) lvl = l;
  }
  if (prevSame) {
    int p = int(prev.x + 0.5);
    if (p < L) {
      float ip = inkAt(cat, p);
      float lo = p > 0 ? 0.5 * (inkAt(cat, p - 1) + ip) : -1.0;
      float hi = p < L - 1 ? 0.5 * (ip + inkAt(cat, p + 1)) : 2.0;
      float gap = (p > 0 ? ip - inkAt(cat, p - 1) : 0.0) + (p < L - 1 ? inkAt(cat, p + 1) - ip : 0.0);
      float margin = max(uHyst * gap, uHystAbs) * uHystK[cat];
      if (I > lo - margin && I < hi + margin) lvl = p;
    }
  }

  // variante du palier : tirée du motif ancré dans la scène (elle glisse avec elle), avec hystérésis
  int row = cat * ${MAX_LEVELS} + lvl;
  float nv = texelFetch(tRamp, ivec2(0, row), 0).g;
  float pv = clamp(e.z, 0.0, 0.9999) * max(nv, 1.0);
  float variant = min(floor(pv), max(nv - 1.0, 0.0));
  if (prevSame && int(prev.x + 0.5) == lvl) {
    float q = prev2.x;
    if (q < nv && abs(pv - (q + 0.5)) < 0.8) variant = q;
  }

  float outI = I;
  float glyph = -1.0;
  float bin = -1.0;
  float mode = 0.0; // 0 rampe, 1 trait, 2 contour (gardé d'une image à l'autre : hystérésis des bascules)
  float famW = cat < 4 ? c[cat] : (cat < 8 ? c2[cat - 4] : c3[cat - 8]);
  bool wasLine = prevSame && prev2.z > 0.5 && prev2.z < 1.5;
  bool wasContour = prevSame && prev2.z > 1.5;

  // trait orienté (bois fin, brins d'herbe penchés, crêtes et hachures) : direction donnée par la scène
  float strength = length(e.xy) / max(famW, 1e-3);
  float lineMin = uLineMin * uLineMinK[cat];
  if (lvl > 0 && strength > lineMin - (wasLine ? 0.15 * uLineMinK[cat] : 0.0) && famW < uLineCov[cat] + (wasLine ? 0.2 : 0.0)) {
    float t = 2.0 * atan(e.y, e.x) / 3.14159265; // -2..2 ; 0 = horizontal, 1 = montante, ±2 = horizontal
    float b = mod(floor(t + 0.5), 4.0);          // 0 horizontal, 1 montante, 2 verticale, 3 descendante
    float pb = prev2.y;
    if (wasLine && pb >= 0.0) {
      float dd = abs(mod(t - pb + 2.0, 4.0) - 2.0);
      if (dd < 0.7) b = pb;
    }
    int gi = b < 0.5 ? 0 : (b < 1.5 ? 3 : (b < 2.5 ? 2 : 1));
    float g = uFamGlyph[cat * 4 + gi];
    if (g >= 0.0) { glyph = 100.0 + g; bin = b; mode = 1.0; }
  }

  // contour de la couronne : case à moitié couverte de fleurs, au bord extérieur
  float hc = wasContour ? 0.08 : 0.0;
  // seulement sur la silhouette extérieure (case en partie vide : ciel), jamais dans les creux entre grappes
  if (cat == 0 && glyph < 0.0 && uContour[0] >= 0.0 && c.x > 0.12 - hc && c.x < 0.8 + hc && d.a < 0.8 + hc && lvl > 0) {
    vec2 mm = m.xy / max(c.x, 1e-3);
    if (length(mm) > 0.1 - 0.5 * hc) {
      vec2 n = -normalize(mm);                     // normale sortante (vers le vide)
      ivec2 nb = clamp(cell + ivec2(round(n * 1.3)), ivec2(0), uGrid - 1);
      if (texelFetch(tCat, nb, 0).x < 0.1 + hc) {
        float phi = degrees(atan(n.y, n.x));
        float sec = (90.0 - phi) / 45.0;
        float k = mod(floor(sec + 0.5), 8.0);
        // secteur précédent gardé tant qu'on n'en sort pas nettement
        if (wasContour && prev2.y >= 0.0 && abs(mod(sec - prev2.y + 4.0, 8.0) - 4.0) < 0.75) k = prev2.y;
        glyph = 100.0 + uContour[int(k)];
        bin = k;
        mode = 2.0;
      }
    }
  }

  float ow = o.x;
  // ce qui masque la particule dans la case : catégories « occultantes », sans la particule elle-même
  float occ = max(0.0, dot(c, uOccA) + dot(c2, uOccB) + dot(c3, uOccC) - ow * uOccA[oc]);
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
        float pb = mod(floor(a * 4.0 + 0.5), 4.0);    // 0 horizontal, 1 montante, 2 verticale, 3 descendante
        glyph = pb < 0.5 ? 0.0 : (pb < 1.5 ? 3.0 : (pb < 2.5 ? 2.0 : 1.0));
        if (face > 0.74) glyph = 5.0;
        else if (face > 0.5) glyph = 4.0;
      }
      outI = pOut;
      cat = oc;
      lvl = 0;
      bin = -1.0;
      mode = 0.0;
      aer = 0.0;
    }
  }

  oState = vec4(float(lvl), float(cat), outI, glyph);
  oAux = vec4(d.y, d.a, d.a > 1e-4 ? d.z / d.a : 0.0, aer);
  // couverture solide (masque du ciel) : sans les lumières du ciel (3), les nuages (8) ni les pétales en vol
  float solid = clamp(d.a - c.w - c3.x - o.x, 0.0, 1.0);
  oState2 = vec4(variant, bin, mode, solid);
}`;

// Couleur d'une case : deux teintes par catégorie mélangées par le ton, un plancher de luminosité,
// une troisième teinte (lumière) vers laquelle tendent les cases les plus intenses, la teinte de
// l'éclairage, puis la perspective aérienne (le lointain tend vers la couleur de la brume).
// Tout est continu : aucune marche de couleur d'un palier à l'autre.
export const PALETTE_GLSL = /* glsl */ `
uniform vec3 uCatA[${CATS}];
uniform vec3 uCatB[${CATS}];
uniform vec3 uCatL[${CATS}];
uniform float uLightAmt[${CATS}];
uniform float uGain[${CATS}];
uniform float uDim[${CATS}];
uniform float uTintAmt[${CATS}];
uniform vec3 uTint;
uniform vec3 uTintShadow; // teinte des cases sombres (ombres) ; = uTint hors couchant
uniform vec3 uHaze;
// couleur de la brume : uniforme par défaut ; la passe finale la remplace par celle du ciel à ce pixel
vec3 hazeNow = vec3(0.0);
vec3 cellColor(int cat, float tone, float I, float aer) {
  vec3 base = mix(uCatA[cat], uCatB[cat], clamp(tone, 0.0, 1.0));
  vec3 col = base * mix(uDim[cat], 1.0, smoothstep(0.0, 0.7, I));
  col = mix(col, uCatL[cat], smoothstep(0.5, 1.0, I) * uLightAmt[cat]);
  col *= uGain[cat];
  // ombres et lumières teintées séparément (au couchant : ombres violettes, lumières dorées)
  vec3 tint = mix(uTintShadow, uTint, smoothstep(0.15, 0.75, I));
  col = mix(col, col * tint, uTintAmt[cat]);
  return mix(col, hazeNow, aer * 0.7);
}
// pétale isolé : toujours rose franc (jamais assombri vers le gris), un peu plus sombre posé au sol
vec3 petalColor(float tone, float I, bool lying) {
  vec3 col = mix(uCatA[0], uCatB[0], clamp(tone, 0.0, 1.0)) * mix(0.86, 1.0, I) * (lying ? 0.92 : 1.0);
  col = mix(col, uCatL[0], 0.25 * smoothstep(0.6, 1.0, I) * uLightAmt[0]);
  return mix(col, col * uTint, uTintAmt[0]);
}
bool isPetal(float w) { return w >= 0.0 && w < 99.0; }`;

// Halo : source à la résolution des cases (couleur × intensité × poids de la famille).
// Sortie 1 (même résolution, filtrage linéaire) : l'« air » de chaque case : (couverture solide,
// solide × perspective aérienne, couverture des nuages, 0). Échantillonnée en bilinéaire par la passe
// finale, elle donne des bords doux (jamais de blocs) au ciel, au voile de brume et aux rayons.
export const GLOW_SRC_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tState2;
uniform sampler2D tAux;
uniform float uGlowW[${CATS}];
uniform float uFlashGlow;
uniform float uPetalGlowBoost; // pétales dans la lumière (couchant) : halo renforcé
${PALETTE_GLSL}
layout(location = 0) out highp vec4 oColor;
layout(location = 1) out highp vec4 oAir;
void main() {
  hazeNow = uHaze;
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 st = texelFetch(tState, c, 0);
  vec4 st2 = texelFetch(tState2, c, 0);
  vec4 aux = texelFetch(tAux, c, 0);
  int cat = int(st.y + 0.5);
  vec3 s = vec3(0.0);
  if (isPetal(st.w)) s = petalColor(aux.x, st.z, st.w > 5.5) * 0.6 * uGlowW[0] * (1.0 + uPetalGlowBoost);
  else if (st.x > 0.5 || st.w >= 99.0) s = cellColor(cat, aux.x, st.z, aux.w) * st.z * uGlowW[cat];
  // éclat bref (éclosion au clic) : un halo rose qui s'ajoute puis s'éteint
  s += mix(uCatA[0], uCatB[0], 0.3) * aux.z * uFlashGlow;
  float solid = st2.w;
  // alpha (flouté avec le halo) : solides PROCHES seulement ; le lointain brumeux compte comme du fond pour le
  // liseré de contre-jour (la couronne s'allume aussi devant des montagnes)
  oColor = vec4(s, solid * (1.0 - 0.85 * aux.w));
  oAir = vec4(solid, solid * aux.w, (cat == 8 && st.x > 0.5) ? 1.0 : 0.0, 0.0);
}`;

// Flou séparable du halo (et de son canal alpha : masque solide flouté), à pas exprimé en cases (uStep) :
// son rayon reste le même en pixels quelle que soit la finesse de la grille (échantillonnage bilinéaire).
export const GLOW_H_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform ivec2 uGrid;
uniform float uStep;
layout(location = 0) out highp vec4 oColor;
void main() {
  vec2 px = vec2(1.0 / float(uGrid.x), 0.0) * uStep;
  vec2 uv = gl_FragCoord.xy / vec2(uGrid);
  vec4 s = texture(tSrc, uv) * 0.2;
  s += (texture(tSrc, uv + px) + texture(tSrc, uv - px)) * 0.17;
  s += (texture(tSrc, uv + 2.0 * px) + texture(tSrc, uv - 2.0 * px)) * 0.12;
  s += (texture(tSrc, uv + 3.0 * px) + texture(tSrc, uv - 3.0 * px)) * 0.07;
  s += (texture(tSrc, uv + 4.0 * px) + texture(tSrc, uv - 4.0 * px)) * 0.04;
  oColor = s;
}`;

export const GLOW_V_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform ivec2 uGrid;
uniform float uStep;
layout(location = 0) out highp vec4 oColor;
void main() {
  vec2 px = vec2(0.0, 1.0 / float(uGrid.y)) * uStep;
  vec2 uv = gl_FragCoord.xy / vec2(uGrid);
  vec4 s = texture(tSrc, uv) * 0.3;
  s += (texture(tSrc, uv + px) + texture(tSrc, uv - px)) * 0.22;
  s += (texture(tSrc, uv + 2.0 * px) + texture(tSrc, uv - 2.0 * px)) * 0.1;
  s += (texture(tSrc, uv + 3.0 * px) + texture(tSrc, uv - 3.0 * px)) * 0.03;
  oColor = s;
}`;

// Direction de vue d'un point de l'écran (uv 0–1), commune aux passes ciel et finale
const VIEW_DIR_GLSL = /* glsl */ `
uniform mat4 uInvVP;
uniform vec3 uCamPos;
vec3 viewDir(vec2 uv) {
  vec4 w = uInvVP * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return normalize(w.xyz / w.w - uCamPos);
}`;

// Fond par défaut (si la scène ne fournit pas de ciel) : fond uni + lueur basse à l'horizon côté astre
export const DEFAULT_SKY_GLSL = /* glsl */ `
uniform vec3 uBg;
uniform vec3 uHzColor;
uniform vec3 uHzDir;
vec4 skyColor(vec3 dir) {
  float el = dir.y;
  float band = exp(-max(el + 0.01, 0.0) / 0.075) * smoothstep(-0.16, -0.01, el);
  vec2 h = dir.xz / max(length(dir.xz), 1e-4);
  vec2 s = uHzDir.xz / max(length(uHzDir.xz), 1e-4);
  float side = 0.3 + 0.7 * pow(max(0.5 + 0.5 * dot(h, s), 0.0), 2.0);
  return vec4(uBg + uHzColor * band * side, 0.0);
}`;

// Passe ciel : à 2× la résolution des cases, filtrage linéaire. La scène fournit
// vec4 skyColor(vec3 dir) : rgb = couleur du ciel dans cette direction, a = éblouissement (proximité du soleil 0–1).
export function skyFrag(skyGlsl) {
  return /* glsl */ `
${VIEW_DIR_GLSL}
uniform vec2 uSkySize;
${skyGlsl}
layout(location = 0) out highp vec4 oColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uSkySize;
  oColor = skyColor(viewDir(uv));
}`;
}

// Rayons crépusculaires : à la résolution des cases, on marche de chaque case vers la position du soleil
// à l'écran en accumulant la lumière du ciel visible autour du soleil (ciel non masqué × proximité du soleil).
// Un relief entre la case et le soleil coupe l'apport : des ombres en rayons partent des sommets, des
// faisceaux passent par les cols. Résultat lisse (textures bilinéaires) : rien ne fourmille.
export const RAYS_FRAG = /* glsl */ `
uniform sampler2D tAir;
uniform vec2 uSunUV;      // position du soleil à l'écran (peut être hors cadre)
uniform float uAspect;    // largeur / hauteur de l'écran
uniform ivec2 uGrid;
layout(location = 0) out highp vec4 oColor;
void main() {
  vec2 uv = gl_FragCoord.xy / vec2(uGrid);
  vec2 delta = (uSunUV - uv);
  float dist = length(delta * vec2(uAspect, 1.0));
  vec2 stepUV = delta / 32.0;
  vec2 p = uv;
  float acc = 0.0, w = 1.0;
  for (int i = 0; i < 32; i++) {
    p += stepUV;
    float vis = (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) ? 1.0 : 1.0 - clamp(texture(tAir, p).r * 1.2, 0.0, 1.0);
    // source : le ciel tout près du soleil (c'est lui que les reliefs découpent)
    float ds = length((uSunUV - p) * vec2(uAspect, 1.0));
    acc += vis * exp(-ds * 12.0) * w;
    w *= 0.985;
  }
  oColor = vec4(acc / 32.0 * 9.0, dist, 0.0, 1.0);
}`;

// Table des rampes : texture (MAX_VARIANTS × CATS·MAX_LEVELS) ; R = indice du glyphe dans l'atlas,
// G (colonne 0) = nombre de variantes du palier, B (colonne 0) = position d'encre du palier (0–1).
const GLYPH_PICK_GLSL = /* glsl */ `
uniform sampler2D tRamp;
uniform float uOrientedGlyph[${ORIENTED_GLYPHS}];
float pickGlyph(vec4 st, vec4 st2) {
  float g = -1.0;
  if (st.w >= 99.0) {
    g = st.w - 100.0;
  } else if (st.w >= 0.0) {
    g = uOrientedGlyph[int(st.w + 0.5)];
  } else {
    int l = int(st.x + 0.5);
    if (l > 0) {
      int row = int(st.y + 0.5) * ${MAX_LEVELS} + l;
      float n = texelFetch(tRamp, ivec2(0, row), 0).g;
      int k = int(min(st2.x, n - 1.0));
      g = texelFetch(tRamp, ivec2(k, row), 0).r;
    }
  }
  return g;
}`;

// Passe finale : ciel (passe ciel, masqué par les solides), fond sombre derrière les solides,
// voile de brume, rayons, halo additif, puis glyphes nets à la résolution de l'écran, avec
// éblouissement près du soleil, liseré de contre-jour et pétales qui s'allument dans la lumière.
export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tState2;
uniform sampler2D tAux;
uniform sampler2D tGlow;
uniform sampler2D tAir;
uniform sampler2D tSky;
uniform sampler2D tRays;
uniform sampler2D tAtlas;
uniform ivec2 uCellPx;
uniform ivec2 uOffsetPx;
uniform ivec2 uGrid;
uniform vec3 uBg;
uniform float uGlow;
uniform float uFlashGain;
uniform vec3 uHzColor;     // lueur d'horizon derrière les solides (atténuée)
uniform vec3 uHzDir;
uniform vec3 uVeilColor;   // voile de brume à l'horizon (couleur × force)
uniform vec2 uVeil;        // élévation du centre de la bande (rad), demi-épaisseur (rad)
uniform float uHazeSky;    // 0–1 : la brume prend la couleur du ciel à ce pixel
uniform vec3 uRayColor;    // rayons crépusculaires (couleur × force)
uniform vec3 uRayDir;      // direction du soleil (monde) : l'éventail des rayons est fixé autour d'elle
uniform vec2 uSunUV;
uniform vec3 uGlare;       // éblouissement près du soleil (couleur × force)
uniform vec3 uBacklight;   // liseré de contre-jour (couleur × force)
uniform float uPetalSpark; // pétales qui s'allument dans la lumière
${VIEW_DIR_GLSL}
${PALETTE_GLSL}
${GLYPH_PICK_GLSL}
layout(location = 0) out highp vec4 oColor;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy) - uOffsetPx;
  vec2 cellF = (vec2(px) + 0.5) / vec2(uCellPx);
  vec2 uv = clamp(cellF / vec2(uGrid), 0.0, 1.0);
  vec3 dir = viewDir(uv);
  vec4 sky = texture(tSky, uv);
  vec4 air = texture(tAir, uv);
  vec4 glow = texture(tGlow, uv);
  // bord net (≈ une demi-case) : le masque bilinéaire est resserré, la silhouette reste celle des glyphes
  float solid = smoothstep(0.25, 0.65, air.r);
  float skyVis = 1.0 - solid;
  // derrière les solides : fond sombre, avec un peu de la lueur d'horizon (comme avant la passe ciel)
  float el = dir.y;
  float band = exp(-max(el + 0.01, 0.0) / 0.075) * smoothstep(-0.16, -0.01, el);
  vec2 hh = dir.xz / max(length(dir.xz), 1e-4);
  vec2 hs = uHzDir.xz / max(length(uHzDir.xz), 1e-4);
  vec3 behind = uBg + uHzColor * band * (0.3 + 0.7 * pow(max(0.5 + 0.5 * dot(hh, hs), 0.0), 2.0));
  vec3 col = mix(behind, sky.rgb, skyVis);
  // voile de brume : bande basse, devant le lointain (ciel bas, pied des reliefs, plaine), jamais devant le proche
  float veil = exp(-abs(el - uVeil.x) / max(uVeil.y, 1e-3));
  vec3 veilCol = mix(uVeilColor, sky.rgb * length(uVeilColor) * 2.2, uHazeSky);
  col += veilCol * veil * clamp(skyVis + air.g * 1.4, 0.0, 1.0);
  // rayons crépusculaires : le ciel et l'air lointain s'éclairent en faisceaux
  if (dot(uRayColor, uRayColor) > 0.0) {
    vec4 r = texture(tRays, uv);
    float fall = exp(-r.g * 1.6);
    // éventail : faisceaux clairs et sombres en alternance autour du soleil (angle autour de son axe, fixé dans
    // le monde : ils ne bougent pas quand la caméra tourne) ; rien tout près du cœur du soleil
    vec3 ra = normalize(cross(uRayDir, vec3(0.0, 1.0, 0.0)));
    vec3 rb = cross(ra, uRayDir);
    float th = atan(dot(dir, rb), dot(dir, ra));
    float s = sin(th * 5.0 + 1.3) * 0.55 + sin(th * 11.0 + 4.1) * 0.3 + sin(th * 19.0 + 2.2) * 0.15;
    float beams = 0.35 + 0.65 * smoothstep(-0.6, 0.9, s);
    float away = smoothstep(0.03, 0.14, acos(clamp(dot(dir, uRayDir), -1.0, 1.0)));
    // dans le ciel et un peu dans la brume lointaine, jamais devant le relief lui-même
    col += uRayColor * pow(r.r, 1.6) * fall * beams * away * clamp(skyVis + air.g * 0.25, 0.0, 1.0);
  }
  col += glow.rgb * uGlow;
  hazeNow = mix(uHaze, sky.rgb * 1.6, uHazeSky * 0.6);
  ivec2 size = uGrid * uCellPx;
  if (px.x >= 0 && px.y >= 0 && px.x < size.x && px.y < size.y) {
    ivec2 cell = px / uCellPx;
    ivec2 inPx = px - cell * uCellPx;
    vec4 st = texelFetch(tState, cell, 0);
    vec4 st2 = texelFetch(tState2, cell, 0);
    float g = pickGlyph(st, st2);
    if (g >= 0.0) {
      float a = texelFetch(tAtlas, ivec2(int(g + 0.5) * uCellPx.x + inPx.x, inPx.y), 0).r;
      if (a > 0.0) {
        vec4 aux = texelFetch(tAux, cell, 0);
        bool petal = isPetal(st.w);
        vec3 gc = petal ? petalColor(aux.x, st.z, st.w > 5.5) : cellColor(int(st.y + 0.5), aux.x, st.z, aux.w);
        float glare = sky.a;
        // éblouissement : près du soleil, les glyphes s'éclaircissent et blanchissent un peu
        gc = mix(gc, gc * 1.25 + uGlare, glare);
        if (petal) {
          // un pétale qui traverse la lumière s'allume (doré-rose)
          gc += uBacklight * uPetalSpark * glare * (0.5 + 0.5 * skyVis);
        } else {
          // liseré de contre-jour : une case solide au bord du ciel (masque flouté < 1) près du soleil
          float edge = clamp((1.0 - glow.a) * 1.6, 0.0, 1.0) * st2.w;
          float wrap = clamp(edge * glare * 2.3, 0.0, 1.0);
          gc = mix(gc, uBacklight * (0.55 + 0.6 * lum(gc)) + gc * 0.35, wrap * step(0.001, dot(uBacklight, uBacklight)));
        }
        col += a * gc * (1.0 + aux.z * uFlashGain);
      }
    }
  }
  oColor = vec4(col, 1.0);
}`;

// Sonde de test : indice de glyphe (+1), catégorie, pétale (+1) par case, en octets lisibles.
// uMode 1 : couleur réelle du glyphe (même calcul que la passe finale, sans éblouissement), pour vérifier les couleurs.
export const PROBE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tState2;
uniform sampler2D tAux;
uniform int uMode;
${PALETTE_GLSL}
${GLYPH_PICK_GLSL}
layout(location = 0) out highp vec4 oColor;
void main() {
  hazeNow = uHaze;
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 st = texelFetch(tState, cell, 0);
  float g = pickGlyph(st, texelFetch(tState2, cell, 0));
  if (uMode == 1) {
    vec4 aux = texelFetch(tAux, cell, 0);
    vec3 gc = g < 0.0 ? vec3(0.0) : isPetal(st.w) ? petalColor(aux.x, st.z, st.w > 5.5) : cellColor(int(st.y + 0.5), aux.x, st.z, aux.w);
    oColor = vec4(clamp(gc, 0.0, 1.0), 1.0);
  } else {
    oColor = vec4((g + 1.0) / 255.0, st.y / 255.0, isPetal(st.w) ? (st.w + 1.0) / 255.0 : 0.0, 1.0);
  }
}`;
