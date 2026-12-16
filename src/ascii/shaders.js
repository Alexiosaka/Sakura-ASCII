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
  float fI = 0.0, fA = 0.0; // intensité et couverture des seuls fleurs et bois (z-buffer : session 7)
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
      float fw = clamp(sc.x + sc.y, 0.0, 1.0);
      fI += w * sd.r * sd.a * fw;
      fA += w * sd.a * fw;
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
  // xy : barycentre des fleurs ; zw : intensité (prémultipliée) et couverture des fleurs et du bois seuls, pour que
  // ce qui est derrière eux dans la case ne change pas leur intensité (z-buffer)
  oMoment = vec4(m.xy / msum, fI / wsum, fA / wsum);
  oCat3 = c3;
}`;

// Profondeur d'une case pour une famille : moyenne de la profondeur linéaire (distance le long de l'axe de vue)
// des sous-échantillons où cette famille pèse le plus ; repli : le sous-échantillon couvert le plus proche ;
// -1 si la case ne montre que le ciel (profondeur vide).
export const CELL_DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tSCat;
uniform sampler2D tSCat2;
uniform sampler2D tSCat3;
uniform int uSS;
uniform float uNear;
uniform float uFar;
float linDepth(float z) { float n = 2.0 * z - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - n * (uFar - uNear)); }
float famWeight(ivec2 q, int fam) {
  vec4 v = fam < 4 ? texelFetch(tSCat, q, 0) : (fam < 8 ? texelFetch(tSCat2, q, 0) : texelFetch(tSCat3, q, 0));
  return v[fam - (fam / 4) * 4];
}
// dRange (sortie) : profondeurs min et max des sous-échantillons retenus (couronne : fleurs à plusieurs mètres d'écart)
vec2 dRange = vec2(0.0);
float cellDepth(ivec2 cell, int fam) {
  float wMax = 0.0, nearest = 1e9;
  ivec2 hi = textureSize(tDepth, 0) - 1;
  // même empreinte que la moyenne par case (passe 1) : la case et une bordure d'un sous-échantillon chez ses voisines
  for (int j = -1; j <= 4; j++) { if (j > uSS) break;
    for (int i = -1; i <= 4; i++) { if (i > uSS) break;
      ivec2 q = clamp(cell * uSS + ivec2(i, j), ivec2(0), hi);
      float z = texelFetch(tDepth, q, 0).r;
      if (z < 0.99999) nearest = min(nearest, linDepth(z));
      wMax = max(wMax, famWeight(q, fam));
    }
  }
  if (wMax < 1e-3) { dRange = vec2(nearest); return nearest < 1e8 ? nearest : -1.0; }
  float sum = 0.0, n = 0.0;
  dRange = vec2(1e9, 0.0);
  for (int j = -1; j <= 4; j++) { if (j > uSS) break;
    for (int i = -1; i <= 4; i++) { if (i > uSS) break;
      ivec2 q = clamp(cell * uSS + ivec2(i, j), ivec2(0), hi);
      float z = texelFetch(tDepth, q, 0).r;
      if (z < 0.99999 && famWeight(q, fam) >= 0.5 * wMax) {
        float lz = linDepth(z);
        sum += lz; n += 1.0; dRange = vec2(min(dRange.x, lz), max(dRange.y, lz));
      }
    }
  }
  if (n < 0.5) dRange = vec2(nearest);
  return n > 0.0 ? sum / n : (nearest < 1e8 ? nearest : -1.0);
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
uniform sampler2D tPrev3;
uniform sampler2D tRamp;
uniform ivec2 uGrid;
// reprojection : la mémoire d'une image à l'autre suit le contenu de la scène, pas la case de l'écran
uniform mat4 uCamWorld;               // caméra courante (monde ← vue)
uniform vec2 uProjK;                  // projection courante : éléments [0] et [5]
uniform mat4 uPrevView;               // caméra de l'image précédente
uniform mat4 uPrevProj;
uniform float uLinkTol;               // écart relatif de profondeur toléré pour garder le lien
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
uniform float uFamKeep;               // la famille précédente est gardée tant qu'elle vaut cette part de la meilleure
uniform float uFlowerKeep;            // une case de fleurs le reste tant que sa couverture de fleurs dépasse ce seuil
uniform float uVarKeep;               // hystérésis de variante (0,5 = aucune)
uniform float uLineHystK;             // multiplicateur des hystérésis de trait (force, couverture, angle)
uniform float uContourHyst;           // hystérésis du contour de la couronne
// caractère choisi par la forme (session 6) : bords de l'écorce et des reliefs
uniform float uByShape;               // 1 : actif
// table de formes : ligne 0 = vecteur de forme de chaque glyphe de l'atlas (colonne = indice ; encre dans 4 zones :
// haut-g, haut-d, bas-g, bas-d) ; ligne 1 + famille = ses candidats (R = indice d'atlas ; colonne 0 : G = nombre)
uniform sampler2D tShapeTab;
uniform float uShapeContrast;         // exposant du renforcement de contraste (global et directionnel)
uniform float uShapeKeep;             // le glyphe précédent est gardé tant que le nouveau n'est pas meilleur de cette part
uniform float uDotBand;               // ronds au rayon continu : l'intensité affichée des fleurs ne bouge que d'au moins ceci
uniform float uBehind;                // 1 : une famille de devant trop faible pour dessiner sa forme laisse la case à celle de derrière
uniform float uBehindCov;             // bord : la famille de derrière peut prendre une case couverte en dessous de cette part
uniform float uOccCov;                // z-buffer (session 7) : couronne + bois au-delà de cette part de la case → rien de derrière
uniform float uFineRowsS;             // trame fine des fleurs : leur palier n'est plus dessiné (seulement présent / absent)
uniform float uFamLum[${CATS}];       // luminosité de la couleur de chaque famille (milieu de ses deux teintes)
uniform vec3 uTint;                   // teinte de l'éclairage (comme la palette) et part prise par chaque famille
uniform float uTintAmt[${CATS}];
layout(location = 0) out highp vec4 oState;
layout(location = 1) out highp vec4 oAux;
layout(location = 2) out highp vec4 oState2;
layout(location = 3) out highp vec4 oState3;
${HASH_GLSL}
${CELL_DEPTH_GLSL}
// position dans l'image précédente (en cases, centres entiers) et profondeur attendue vue de la caméra précédente,
// du point vu dans cette case à la profondeur d (d < 0 : ciel, direction seule) ; w = 0 si hors champ
vec4 reproject(ivec2 cell, float d) {
  vec2 ndc = (vec2(cell) + 0.5) / vec2(uGrid) * 2.0 - 1.0;
  vec4 v = d > 0.0 ? vec4(ndc * d / uProjK, -d, 1.0) : vec4(ndc / uProjK, -1.0, 0.0);
  vec4 pv = uPrevView * (uCamWorld * v);
  vec4 pc = uPrevProj * pv;
  if (pc.w <= 1e-5) return vec4(0.0);
  return vec4((pc.xy / pc.w * 0.5 + 0.5) * vec2(uGrid) - 0.5, -pv.z, 1.0);
}
float inkAt(int cat, int l) { return texelFetch(tRamp, ivec2(0, cat * ${MAX_LEVELS} + l), 0).b; }
// ce qu'une famille dessine vraiment dans la case : encre réelle du glyphe (part de la case) × luminosité de sa couleur
// (teinte de l'heure comprise) × intensité ; sert à comparer deux familles entre elles
float drawnLum(int cat, int l, float I) {
  float ink = texelFetch(tRamp, ivec2(0, cat * ${MAX_LEVELS} + l), 0).a;
  float tl = dot(uTint, vec3(0.2126, 0.7152, 0.0722));
  return ink * uFamLum[cat] * mix(1.0, tl, uTintAmt[cat]) * (0.5 + 0.5 * I);
}
// palier : le glyphe dont l'encre (rangée, normalisée) est la plus proche de l'intensité ; on ne quitte un palier
// (keep : même contenu à l'image précédente) que si l'on sort nettement de sa plage (hystérésis en unités d'encre)
int levelOf(int cat, float I, bool keep, float prevLvl) {
  int L = int(uLevels[cat] + 0.5);
  int lvl = 0;
  for (int l = 1; l < ${MAX_LEVELS}; l++) {
    if (l >= L) break;
    if (I >= 0.5 * (inkAt(cat, l - 1) + inkAt(cat, l))) lvl = l;
  }
  if (keep) {
    int p = int(prevLvl + 0.5);
    if (p < L) {
      float ip = inkAt(cat, p);
      float lo = p > 0 ? 0.5 * (inkAt(cat, p - 1) + ip) : -1.0;
      float hi = p < L - 1 ? 0.5 * (ip + inkAt(cat, p + 1)) : 2.0;
      float gap = (p > 0 ? ip - inkAt(cat, p - 1) : 0.0) + (p < L - 1 ? inkAt(cat, p + 1) - ip : 0.0);
      float margin = max(uHyst * gap, uHystAbs) * uHystK[cat];
      if (I > lo - margin && I < hi + margin) lvl = p;
    }
  }
  return lvl;
}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(tData, cell, 0);
  vec4 c = texelFetch(tCat, cell, 0);
  vec4 c2 = texelFetch(tCat2, cell, 0);
  vec4 c3 = texelFetch(tCat3, cell, 0);
  vec4 o = texelFetch(tOriented, cell, 0);
  vec4 e = texelFetch(tExtra, cell, 0);
  vec4 m = texelFetch(tMoment, cell, 0);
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
  int rawCat = cat;

  // ---- mémoire : l'état de l'image précédente là où se trouvait le contenu de cette case ----
  // La profondeur de la famille dominante brute donne la position p de ce contenu dans l'image précédente.
  // Le décalage sous-case φ (contenu suivi − centre de case) est un champ lisse : interpolé en p, il donne une
  // source unique q = arrondi(p − φ) ; toute une région se décale ainsi d'un nombre entier de cases au même moment
  // (aucune case dupliquée ni sautée), et un mouvement lent finit quand même par avancer.
  float dRaw = cellDepth(cell, rawCat);
  vec2 rangeRaw = dRange;
  vec4 rp = reproject(cell, dRaw);
  bool hasPrev = uReset < 0.5 && rp.w > 0.5;
  ivec2 qPrev = cell;
  vec2 phi = vec2(0.0);
  if (hasPrev) {
    vec2 fl = floor(rp.xy), fr = rp.xy - fl;
    ivec2 q0 = ivec2(fl);
    vec2 pb = vec2(0.0);
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      ivec2 qq = clamp(q0 + ivec2(i, j), ivec2(0), uGrid - 1);
      float w = (i == 0 ? 1.0 - fr.x : fr.x) * (j == 0 ? 1.0 - fr.y : fr.y);
      pb += w * texelFetch(tPrev3, qq, 0).xy;
    }
    vec2 geo = rp.xy - pb;            // position du contenu suivi (centres de case entiers)
    vec2 src = floor(geo + 0.5);
    phi = src + pb - rp.xy;
    qPrev = ivec2(src);
    hasPrev = qPrev.x >= 0 && qPrev.y >= 0 && qPrev.x < uGrid.x && qPrev.y < uGrid.y;
  }
  vec4 prev = texelFetch(tPrev, qPrev, 0);
  vec4 prev2 = texelFetch(tPrev2, qPrev, 0);
  vec4 prev3 = texelFetch(tPrev3, qPrev, 0);
  int pc = int(prev.y + 0.5);
  float dShow = dRaw;
  if (hasPrev) {
    // rejet de l'historique : même contenu seulement si même famille (ou famille encore bien présente)
    // ET profondeur concordante ; sinon décision neuve, sans maintien ni hystérésis hérités
    float ps = pc < 4 ? sA[pc] : (pc < 8 ? sB[pc - 4] : sC[pc - 8]);
    // (la famille doit être présente dans la case : une case vide a la famille 0 par défaut, sans aucune fleur)
    bool famOk = ps > 0.0 && (pc == rawCat || ps >= best * uFamKeep || (pc == 0 && c.x > uFlowerKeep));
    // profondeur mémorisée comparée à la PLAGE des profondeurs de la famille dans la case (vue de la caméra
    // précédente), élargie de la tolérance : une case de couronne mêle des fleurs à plusieurs mètres d'écart
    float dq = prev3.z, dHere = dRaw, zp = rp.z;
    vec2 rg = rangeRaw;
    if (famOk && pc != rawCat) { dHere = cellDepth(cell, pc); rg = dRange; zp = reproject(cell, dHere).z; }
    vec2 rgp = rg + (zp - dHere);
    bool depthOk = dHere < 0.0 ? dq < 0.0 : (dq > 0.0 && dq >= rgp.x * (1.0 - uLinkTol) && dq <= rgp.y * (1.0 + uLinkTol));
    hasPrev = famOk && depthOk;
    if (hasPrev) { cat = pc; dShow = dHere; }
  }
  // z-buffer (session 7) : là où la couronne (fleurs) et le bois couvrent ensemble une part significative de la case,
  // rien de ce qui est derrière eux ne s'y affiche : ni roche, plaine, brume, nuages, lumières du ciel ou tapis (la
  // mémoire ne peut pas non plus les y garder). L'herbe (2) peut être devant le tronc : elle garde sa place.
  // Hystérésis : une case déjà dessinée par les fleurs ou le bois le reste jusqu'à uOccCov − 0,1.
  float frontCov = c.x + c.y;
  bool prevFront = uReset < 0.5 && rp.w > 0.5 && (pc == 0 || pc == 1);
  bool occFront = uOccCov > 0.0 && frontCov >= uOccCov - (prevFront ? 0.1 : 0.0);
  if (occFront && cat != 0 && cat != 1 && cat != 2) {
    cat = c.x * uPrioA.x >= c.y * uPrioA.y ? 0 : 1;
    hasPrev = hasPrev && pc == cat;
    dShow = cellDepth(cell, cat);
  }
  // la case précédente était dessinée par la même famille (rampe, trait ou contour ; un pétale posé dessus ne
  // change rien : la case garde sa famille de fond sous le pétale)
  bool prevSame = hasPrev && pc == cat;

  // perspective aérienne : le lointain se resserre vers une intensité de brume (moins de contraste)
  float aer = clamp(e.w * uAerial, 0.0, 1.0);
  // case couverte par la couronne ou le bois : leur intensité seule (prémultipliée par leur propre couverture, comme
  // devant un ciel vide) ; la montagne vue entre deux grappes ne fait plus varier la taille des ronds
  float dr = occFront && (cat == 0 || cat == 1) ? m.z : d.r;
  float I = clamp(pow(max(dr * uExposure * uExpo[cat], 0.0), uGamma), 0.0, 1.0);
  I = mix(I, uHazeI, aer * 0.4);
  // débruitage temporel : une petite variation d'une image à l'autre (sous-échantillons d'un rameau qui
  // oscille d'un demi-pixel) est lissée ; un vrai changement (mouvement, lumière) passe tel quel
  if (prevSame) {
    float dI = I - prev.z;
    I = mix(prev.z + dI * uDenoise, I, smoothstep(0.06, 0.16, abs(dI)));
  }

  // palier (hystérésis en unités d'encre)
  int lvl = levelOf(cat, I, prevSame, prev.x);
  // jamais de glyphe sans contenu : la mémoire ne garde pas un palier quand la famille a quitté la case
  float famW = cat < 4 ? c[cat] : (cat < 8 ? c2[cat - 4] : c3[cat - 8]);
  if (famW < 0.02) lvl = 0;
  // rien ne dessine plus sombre que ce qui est derrière : une famille de devant trop faible pour dessiner sa forme
  // (palier vide) ou (option, uBehindCov > 0, 0 par défaut : elle faisait osciller les bords au vent) qui ne couvre qu'une part de la case laisse la case à celle
  // des familles présentes derrière elle (≥ 15 % de la case : un fin rameau dans un trou de la couronne oscillait) qui dessine le plus de lumière (encre réelle × couleur),
  // si elle en dessine plus que la famille de devant (marge de 10 % : pas de bascule au seuil) ; la montagne garde
  // ses traits au bord des fleurs
  // hystérésis : la famille affichée à l'image précédente (même contenu) garde un avantage de 50 % (le vent fait osciller deux familles qui dessinent autant), et une case déjà
  // passée à la famille de derrière y reste jusqu'à une couverture de devant de uBehindCov + 0,15
  bool wasFront = hasPrev && pc == cat;
  // (jamais dans une case couverte par la couronne ou le bois : z-buffer, voir plus haut)
  if (uBehind > 0.5 && !occFront && (lvl == 0 || famW < uBehindCov + (hasPrev && pc != cat && uBehindCov > 0.0 ? 0.15 : 0.0))) {
    float bestL = lvl == 0 ? 0.0 : drawnLum(cat, lvl, I) * (wasFront ? 1.5 : 1.1);
    int fb = -1, lbB = 0; float IbB = 0.0, fbW = 0.0; bool keepBB = false; // familles de derrière : ≥ 15 % de la case
    for (int k = 0; k < ${CATS}; k++) {
      if (k == cat) continue;
      float wk = k < 4 ? c[k] : (k < 8 ? c2[k - 4] : c3[k - 8]);
      if (wk < 0.15) continue;
      bool keepB = hasPrev && pc == k;
      float Ib = clamp(pow(max(d.r * uExposure * uExpo[k], 0.0), uGamma), 0.0, 1.0);
      Ib = mix(Ib, uHazeI, aer * 0.4);
      if (keepB) { float dIb = Ib - prev.z; Ib = mix(prev.z + dIb * uDenoise, Ib, smoothstep(0.06, 0.16, abs(dIb))); }
      int lb = levelOf(k, Ib, keepB, prev.x);
      float dl = lb > 0 ? drawnLum(k, lb, Ib) * (keepB ? 1.5 : 1.0) : 0.0;
      if (dl > bestL) { bestL = dl; fb = k; lbB = lb; IbB = Ib; fbW = wk; keepBB = keepB; }
    }
    if (fb >= 0) { cat = fb; lvl = lbB; I = IbB; famW = fbW; prevSame = keepBB; }
  }

  // trame fine (session 7 bis) : la taille et l'éclat des ronds des fleurs viennent directement des fleurs ; leur palier
  // ne sert plus qu'à dire « présent » : figé au premier palier, il n'hésite plus entre deux au vent
  if (uFineRowsS > 0.5 && cat == 0 && lvl > 0) lvl = 1;
  // variante du palier : tirée du motif ancré dans la scène (elle glisse avec elle), avec hystérésis
  int row = cat * ${MAX_LEVELS} + lvl;
  float nv = texelFetch(tRamp, ivec2(0, row), 0).g;
  float pv = clamp(e.z, 0.0, 0.9999) * max(nv, 1.0);
  float variant = min(floor(pv), max(nv - 1.0, 0.0));
  if (prevSame && int(prev.x + 0.5) == lvl) {
    float q = prev2.x;
    if (q < nv && abs(pv - (q + 0.5)) < uVarKeep) variant = q;
  }

  float outI = I;
  float glyph = -1.0;
  float bin = -1.0;
  float mode = 0.0; // 0 rampe, 1 trait, 2 contour (gardé d'une image à l'autre : hystérésis des bascules)
  bool wasLine = prevSame && prev2.z > 0.5 && prev2.z < 1.5;
  bool wasContour = prevSame && prev2.z > 1.5 && prev2.z < 2.5;
  bool wasShape = prevSame && prev2.z > 2.5;

  // trait orienté (bois fin, brins d'herbe penchés, crêtes et hachures) : direction donnée par la scène
  float strength = length(e.xy) / max(famW, 1e-3);
  float lineMin = uLineMin * uLineMinK[cat];
  if (lvl > 0 && strength > lineMin - (wasLine ? 0.15 * uLineHystK * uLineMinK[cat] : 0.0) && famW < uLineCov[cat] + (wasLine ? 0.2 * uLineHystK : 0.0)) {
    float t = 2.0 * atan(e.y, e.x) / 3.14159265; // -2..2 ; 0 = horizontal, 1 = montante, ±2 = horizontal
    float b = mod(floor(t + 0.5), 4.0);          // 0 horizontal, 1 montante, 2 verticale, 3 descendante
    float pb = prev2.y;
    if (wasLine && pb >= 0.0) {
      float dd = abs(mod(t - pb + 2.0, 4.0) - 2.0);
      if (dd < 0.5 + 0.2 * uLineHystK) b = pb;
    }
    int gi = b < 0.5 ? 0 : (b < 1.5 ? 3 : (b < 2.5 ? 2 : 1));
    float g = uFamGlyph[cat * 4 + gi];
    if (g >= 0.0) { glyph = 100.0 + g; bin = b; mode = 1.0; }
  }

  // contour de la couronne : case à moitié couverte de fleurs, au bord extérieur
  float hc = wasContour ? uContourHyst : 0.0;
  // seulement sur la silhouette extérieure (case en partie vide : ciel), jamais dans les creux entre grappes
  // (trame fine : pas de contour, il n'est plus dessiné : sa bascule de secteur au vent restait dans l'état)
  if (uFineRowsS < 0.5 && cat == 0 && glyph < 0.0 && uContour[0] >= 0.0 && c.x > 0.12 - hc && c.x < 0.8 + hc && d.a < 0.8 + hc && lvl > 0) {
    vec2 mm = m.xy / max(c.x, 1e-3);
    if (length(mm) > 0.1 - 0.5 * hc) {
      vec2 n = -normalize(mm);                     // normale sortante (vers le vide)
      ivec2 nb = clamp(cell + ivec2(round(n * 1.3)), ivec2(0), uGrid - 1);
      if (texelFetch(tCat, nb, 0).x < 0.1 + hc) {
        float phi = degrees(atan(n.y, n.x));
        float sec = (90.0 - phi) / 45.0;
        float k = mod(floor(sec + 0.5), 8.0);
        // secteur précédent gardé tant qu'on n'en sort pas nettement
        if (wasContour && prev2.y >= 0.0 && abs(mod(sec - prev2.y + 4.0, 8.0) - 4.0) < 0.5 + 0.25 * uContourHyst / 0.08) k = prev2.y;
        glyph = 100.0 + uContour[int(k)];
        bin = k;
        mode = 2.0;
      }
    }
  }

  // caractère choisi par la forme, sur les bords seulement (écorce, reliefs, en mode rampe) : la couverture de la
  // famille dans les 4 quarts de la case (sous-échantillons) donne un vecteur de forme, renforcé en contraste
  // (global : exposant ; directionnel : un quart voisin d'une région plus couverte s'assombrit), ramené à l'encre
  // du palier choisi, puis comparé aux glyphes candidats de la famille. Hystérésis sur le glyphe précédent.
  if (uByShape > 0.5 && glyph < 0.0 && lvl > 0 && (cat == 1 || cat == 4)) {
    int nc = int(texelFetch(tShapeTab, ivec2(0, cat + 1), 0).g + 0.5);
    if (nc > 0) {
      ivec2 hiS = textureSize(tSCat, 0) - 1;
      vec4 v = vec4(0.0), vn = vec4(0.0), ext = vec4(0.0);
      float mn = 1.0, mx = 0.0;
      float fss = float(uSS);
      for (int j = -1; j <= 4; j++) { if (j > uSS) break;
        for (int i = -1; i <= 4; i++) { if (i > uSS) break;
          float w = famWeight(clamp(cell * uSS + ivec2(i, j), ivec2(0), hiS), cat);
          mn = min(mn, w); mx = max(mx, w);
          int ii = clamp(i, 0, uSS - 1), jj = clamp(j, 0, uSS - 1);
          // quart : x à gauche / à droite, y en haut / en bas (la scène a y vers le haut, l'atlas vers le bas)
          bool right = (float(ii) + 0.5) / fss > 0.5, top = (float(jj) + 0.5) / fss > 0.5;
          int k = (top ? 0 : 2) + (right ? 1 : 0);
          if (i >= 0 && j >= 0 && i < uSS && j < uSS) { v[k] += w; vn[k] += 1.0; }
          else ext[k] = max(ext[k], w);
        }
      }
      // case de bord : écart de couverture > 0,5 pour le devenir, > 0,3 pour le rester (pas de bascule au seuil)
      if (mx - mn > (wasShape ? 0.3 : 0.5)) {
        v /= max(vn, vec4(1.0));
        vec4 M = max(v, ext);
        v = M * pow(v / max(M, vec4(1e-4)), vec4(uShapeContrast));
        int row0 = cat * ${MAX_LEVELS} + lvl;
        float g0 = texelFetch(tRamp, ivec2(int(variant), row0), 0).r;
        vec4 ref = texelFetch(tShapeTab, ivec2(int(g0 + 0.5), 0), 0);
        float mv = dot(v, vec4(0.25));
        if (mv > 1e-3) {
          vec4 tg = v * (dot(ref, vec4(0.25)) / mv);
          float bestD = 1e9, bestG = -1.0, prevD = 1e9;
          float pg = wasShape ? prev.w - 100.0 : -1.0;
          for (int k = 0; k < 16; k++) {
            if (k >= nc) break;
            float gk = texelFetch(tShapeTab, ivec2(k, cat + 1), 0).r;
            vec4 dv = tg - texelFetch(tShapeTab, ivec2(int(gk + 0.5), 0), 0);
            float dd = dot(dv, dv);
            if (dd < bestD) { bestD = dd; bestG = gk; }
            if (abs(gk - pg) < 0.5) prevD = dd;
          }
          if (pg >= 0.0 && prevD <= bestD * (1.0 + uShapeKeep) + 2e-4) bestG = pg;
          if (bestG >= 0.0) { glyph = 100.0 + bestG; bin = -1.0; mode = 3.0; }
        }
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
      // le pétale ne vole pas la case : la famille de fond (palier, trait, contour) reste en x, y, z et en sortie 2 ;
      // le pétale est codé en w : glyphe (partie entière) + 0,9 × intensité (partie fractionnaire)
      glyph += 0.9 * clamp(pOut, 0.0, 1.0);
    }
  }

  // ronds au rayon continu (fleurs, lune) : zone morte sur l'intensité affichée (rayon et éclat), le long du contenu
  // suivi ; une petite variation ne fait plus pulser le rond, un vrai changement passe en entier
  if (uDotBand > 0.0 && (cat == 0 || cat == 3) && (glyph < 0.0 || glyph >= 99.0 ? glyph < 0.0 : true) && prevSame && lvl > 0
      && abs(outI - prev.z) < uDotBand * (cat == 3 ? 1.6 : 1.0)) outI = prev.z; // lune : bord qui glisse, zone morte plus large
  oState = vec4(float(lvl), float(cat), outI, glyph);
  oAux = vec4(d.y, d.a, d.a > 1e-4 ? d.z / d.a : 0.0, aer);
  // couverture solide (masque du ciel) : sans les lumières du ciel (3), les nuages (8) ni les pétales en vol
  float solid = clamp(d.a - c.w - c3.x - o.x, 0.0, 1.0);
  oState2 = vec4(variant, bin, mode, solid);
  // champ de décalage sous-case (gardé même sans lien), profondeur de la famille affichée, et source de la mémoire :
  // 0 = décision neuve, sinon 1 + (dx + 8) + 17 (dy + 8) avec (dx, dy) = case source − case (sondes de test)
  ivec2 dq = clamp(qPrev - cell, ivec2(-8), ivec2(8));
  oState3 = vec4(phi, dShow, hasPrev ? 1.0 + float(dq.x + 8) + 17.0 * float(dq.y + 8) : 0.0);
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
bool isPetal(float w) { return w >= 0.0 && w < 99.0; }
// pétale codé dans la sortie w de l'état : glyphe = partie entière, intensité = partie fractionnaire / 0,9
float petalGlyphOf(float w) { return floor(w); }
float petalI(float w) { return fract(w) / 0.9; }
bool petalLying(float w) { return floor(w) > 5.5; }`;

// Fond doux (session 6) : à la résolution des sous-échantillons de la scène, chaque objet laisse sa couleur de
// famille (même calcul que les glyphes : ton, lumière, teinte, perspective aérienne), assombrie par la force du
// fond, couvrant le ciel selon sa couverture. Couleur prémultipliée : la passe finale la lit en filtrage
// linéaire (4 prises décalées), sans aucune grille. Les pétales en vol, les lumières du ciel, les nuages et les
// reliefs (qui ont leur propre fond) n'y laissent rien (uPaintAmt = 0).
export const PAINT_FRAG = /* glsl */ `
uniform sampler2D tData;
uniform sampler2D tCat;
uniform sampler2D tCat2;
uniform sampler2D tCat3;
uniform sampler2D tOriented;
uniform sampler2D tExtra;
uniform float uPaintAmt[${CATS}];
uniform float uPaintStrength;
uniform float uBody;          // corps opaque de la couronne et du bois (0 = fond doux d'avant)
uniform float uExpo[${CATS}];
uniform float uExposure;
uniform float uAerial;
${PALETTE_GLSL}
layout(location = 0) out highp vec4 oColor;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(tData, q, 0);
  if (d.a < 1e-3 || uPaintStrength <= 0.0) { oColor = vec4(0.0); return; }
  vec4 c = texelFetch(tCat, q, 0), c2 = texelFetch(tCat2, q, 0), c3 = texelFetch(tCat3, q, 0);
  int cat = 0; float best = c.x;
  for (int k = 1; k < 4; k++) if (c[k] > best) { cat = k; best = c[k]; }
  for (int k = 0; k < 4; k++) if (c2[k] > best) { cat = k + 4; best = c2[k]; }
  for (int k = 0; k < 4; k++) if (c3[k] > best) { cat = k + 8; best = c3[k]; }
  float petal = clamp(texelFetch(tOriented, q, 0).x / d.a, 0.0, 1.0);
  float aer = clamp(texelFetch(tExtra, q, 0).w / d.a * uAerial, 0.0, 1.0);
  float I = clamp(d.r * uExposure * uExpo[cat], 0.0, 1.0);
  // sol (herbe, tapis, plaine) : le motif ancré de ses glyphes ne passe qu'adouci dans le fond (une eau calme, pas
  // des stries rayonnantes autour de l'arbre)
  if (cat == 2 || cat == 5 || cat == 6) I = mix(0.45, I, 0.35);
  hazeNow = uHaze;
  vec3 col = cellColor(cat, d.g, I, aer);
  // la part de la famille règle la luminosité du fond ; il couvre le ciel dès qu'elle n'est pas nulle
  float a = d.a * step(1e-3, uPaintAmt[cat]) * (1.0 - petal) * smoothstep(0.0, 0.08, uPaintStrength);
  // corps (session 7 bis) : la couronne et le bois ont leur propre matière, une vraie couleur éclairée et opaque (le
  // fond doux d'avant, à 16 % du rose, valait à peine plus que le ciel : des ronds sur un voile, « vus à travers »)
  // (volume : le dessus éclairé des lobes monte, le dessous creuse ; la couleur de famille ne varie guère d'elle-même)
  // (le bois, plus sombre que le rose, a un corps plus présent : l'écorce, ses sillons et ses lenticelles s'y lisent)
  float k = uBody > 0.0 && (cat == 0 || cat == 1) ? uBody * (cat == 1 ? 1.9 : 1.0) * mix(0.6, 1.08, smoothstep(0.12, 0.85, I)) : uPaintStrength * uPaintAmt[cat];
  // le corps prend la couleur de l'heure (doré au couchant, bleuté la nuit) : il appartient à la scène, il n'est pas
  // posé dessus ; les ronds, eux, gardent le rose protégé
  if (uBody > 0.0 && (cat == 0 || cat == 1)) col = mix(col, col * uTint, 0.3); // (0,5 : saumon à l'aube)
  // rose du corps plus profond (vers le rose soutenu des fleurs) : les ronds clairs s'en détachent sans éblouir
  if (uBody > 0.0 && cat == 0) col *= vec3(1.0, 0.74, 0.86);
  oColor = vec4(col * k * a, a);
}`;

// Traits longs (session 6) : résumé d'une case en un octet par canal, à la résolution des cases, pour que la
// passe finale n'ait qu'une petite texture à lire chez ses 9 voisines (deux textures d'état en flottant par
// voisine faisaient tomber le rendu à 30 i/s en 1080p sur l'UHD 630). R : 1 = trait long ; G : angle (codé) ;
// B : 1 = un trait long dans les 3 × 3 cases autour (la passe finale saute sa boucle partout ailleurs).
export const STROKE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tState2;
uniform sampler2D tCellExtra;
uniform ivec2 uGrid;
layout(location = 0) out highp vec4 oStroke;
bool longAt(ivec2 c) {
  vec4 s = texelFetch(tState, c, 0), s2 = texelFetch(tState2, c, 0);
  int f = int(s.y + 0.5);
  return (f == 1 || f == 2) && s2.z > 0.5 && s2.z < 1.5 && s.x > 0.5;
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float near = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = c + ivec2(i, j);
    if (q.x >= 0 && q.y >= 0 && q.x < uGrid.x && q.y < uGrid.y && longAt(q)) near = 1.0;
  }
  if (!longAt(c)) { oStroke = vec4(0.0, 0.0, near, 1.0); return; }
  float bin = texelFetch(tState2, c, 0).y;
  // classe d'angle (0 horizontal, 1 montant, 2 vertical, 3 descendant ; 60° comme les traits de l'atlas),
  // légèrement variée par le motif ancré dans la scène (±8°, ne bouge pas avec la caméra)
  float base = bin < 0.5 ? 0.0 : (bin < 1.5 ? 60.0 : (bin < 2.5 ? 90.0 : 120.0));
  float jit = (texelFetch(tCellExtra, c, 0).z - 0.5) * 16.0;
  oStroke = vec4(1.0, clamp((base + jit + 10.0) / 200.0, 0.0, 1.0), 1.0, 1.0);
}`;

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
uniform sampler2D tCellCat;    // couverture brute des familles 0–3 par case
uniform float uOccCov;         // z-buffer : seuil de couverture de la couronne + du bois
uniform float uFineRows;       // trame fine des fleurs : leur palier n'est plus dessiné, leur halo suit la couverture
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
  // (trame fine : le halo des fleurs ne dépend plus de leur palier, qui n'est plus dessiné ; sinon il s'allumait et
  // s'éteignait avec lui, d'une image à l'autre)
  float on = st.x > 0.5 || st.w >= 99.0 ? 1.0 : 0.0;
  if (uFineRows > 0.5 && cat == 0) on = smoothstep(0.1, 0.4, aux.y);
  if (on > 0.0) s = cellColor(cat, aux.x, st.z, aux.w) * st.z * uGlowW[cat] * on;
  if (isPetal(st.w)) s += petalColor(aux.x, petalI(st.w), petalLying(st.w)) * 0.6 * uGlowW[0] * (1.0 + uPetalGlowBoost);
  // éclat bref (éclosion au clic) : un halo rose qui s'ajoute puis s'éteint
  s += mix(uCatA[0], uCatB[0], 0.3) * aux.z * uFlashGlow;
  float solid = st2.w;
  // alpha (flouté avec le halo) : solides PROCHES seulement ; le lointain brumeux compte comme du fond pour le
  // liseré de contre-jour (la couronne s'allume aussi devant des montagnes)
  oColor = vec4(s, solid * (1.0 - 0.85 * aux.w));
  // a : la couronne ou le bois cachent tout ce qui est derrière eux dans cette case (z-buffer ; lu en bilinéaire par la
  // passe finale : champ lisse entre les centres des cases, pas de bord en escalier)
  vec4 cc = texelFetch(tCellCat, c, 0);
  float occ = (cat == 0 || cat == 1) && uOccCov > 0.0 ? smoothstep(uOccCov - 0.15, uOccCov, cc.x + cc.y) : 0.0;
  // b : intérieur dense de la couronne ou du bois (couverture minimale des 3 × 3 cases voisines) : hors de cet
  // intérieur (bord de la silhouette, bord d'un trou), le fond doux est relevé à la luminosité de ce qui est derrière
  float mn = 1.0;
  ivec2 hi = textureSize(tCellCat, 0) - 1;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec4 q = texelFetch(tCellCat, clamp(c + ivec2(i, j), ivec2(0), hi), 0);
    mn = min(mn, q.x + q.y);
  }
  oAir = vec4(solid, solid * aux.w, uOccCov > 0.0 ? smoothstep(uOccCov - 0.15, uOccCov, mn) : 0.0, occ);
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
vec3 skyLight = vec3(0.0); // lumière du soleil cachée par les solides (aucune ici)
vec4 skyColor(vec3 dir) {
  float el = dir.y;
  float band = exp(-max(el + 0.01, 0.0) / 0.075) * smoothstep(-0.16, -0.01, el);
  vec2 h = dir.xz / max(length(dir.xz), 1e-4);
  vec2 s = uHzDir.xz / max(length(uHzDir.xz), 1e-4);
  float side = 0.3 + 0.7 * pow(max(0.5 + 0.5 * dot(h, s), 0.0), 2.0);
  return vec4(uBg + uHzColor * band * side, 0.0);
}`;

// Passe ciel : à 2× la résolution des cases, filtrage linéaire. La scène fournit
// vec4 skyColor(vec3 dir) : rgb = couleur du ciel dans cette direction, a = éblouissement (proximité du soleil 0–1),
// et remplit vec3 skyLight : la lumière du soleil (s'ajoute au ciel), seule partie que les solides cachent.
export function skyFrag(skyGlsl) {
  return /* glsl */ `
${VIEW_DIR_GLSL}
uniform vec2 uSkySize;
${skyGlsl}
layout(location = 0) out highp vec4 oColor;
layout(location = 1) out highp vec4 oLight;
void main() {
  vec2 uv = gl_FragCoord.xy / uSkySize;
  oColor = skyColor(viewDir(uv));
  oLight = vec4(skyLight, 0.0);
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
uniform float uFamGlyphP[${CATS * 4}]; // traits par famille (comme la passe d'état), pour le fond sous un pétale
uniform float uContourP[${CONTOUR_GLYPHS}];
float pickGlyph(vec4 st, vec4 st2) {
  float g = -1.0;
  if (st.w >= 99.0) {
    g = st.w - 100.0;
  } else if (st.w >= 0.0) {
    g = uOrientedGlyph[int(floor(st.w))];
  } else if (st2.z > 0.5 && st2.z < 1.5 && st.x > 0.5) {
    // fond sous un pétale (w remis à -1) : trait orienté reconstruit depuis sa classe d'angle
    float b = st2.y;
    int gi = b < 0.5 ? 0 : (b < 1.5 ? 3 : (b < 2.5 ? 2 : 1));
    g = uFamGlyphP[int(st.y + 0.5) * 4 + gi];
  } else if (st2.z > 1.5 && st2.z < 2.5 && st.x > 0.5) {
    g = uContourP[int(st2.y + 0.5)];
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

// Passe finale : le ciel tel qu'il est partout (aucune découpe par case), le fond des reliefs (passe
// arrière-plan : leur matière, au pixel, bords doux), voile de brume, puis la lumière du soleil et les rayons,
// seuls cachés par un masque doux (solides proches flouté, reliefs) ; halo additif ; glyphes nets à la
// résolution de l'écran, avec éblouissement près du soleil, liseré de contre-jour et pétales qui s'allument.
// Le trait d'un glyphe solide garde sa couleur d'encre (posée sur le fond sombre) ; entre les traits, le ciel.
// Trame fine des fleurs (session 7 ter) : un texel par rond (cases × rangées), intensité et couverture des fleurs lues
// une fois dans le rendu de la scène (sous-échantillon sous le centre du rond). La passe finale n'en fait plus qu'une
// lecture par pixel (le calcul par pixel faisait tomber le couchant sous pluie à 30 i/s en 1080p sur l'UHD 630).
export const FINE_FRAG = /* glsl */ `
uniform sampler2D tScene;     // scène : intensité, ton, éclat, couverture (sous-échantillons)
uniform sampler2D tSceneCat;  // scène : poids des familles 0–3 (sous-échantillons)
uniform float uSSf;
uniform float uFineRows;
uniform float uFineExpo;
layout(location = 0) out highp vec4 oFine;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);                 // (colonne de case, rangée de ronds)
  float row = float(p.y), rows = uFineRows;
  ivec2 sq = ivec2(int((float(p.x) + 0.5) * uSSf), int((floor(row / rows) + (mod(row, rows) + 0.5) / rows) * uSSf));
  vec4 sd = texelFetch(tScene, sq, 0);
  float cover = texelFetch(tSceneCat, sq, 0).r * sd.a;
  oFine = vec4(clamp(sd.r * uFineExpo, 0.0, 1.0), cover, 0.0, 1.0);
}`;

export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tState2;
uniform sampler2D tAux;
uniform sampler2D tGlow;
uniform sampler2D tSky;
uniform sampler2D tSkyLight;  // lumière du soleil (passe ciel, 2e sortie)
uniform sampler2D tBackdrop;  // fond des reliefs : couleur prémultipliée, couverture (passe arrière-plan)
uniform float uBackdrop;      // 0 : aucun fond (traits des reliefs posés sur le ciel)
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
// session 6 : formes dessinées
uniform sampler2D tPaint;     // fond doux (prémultiplié), à la résolution des sous-échantillons
uniform float uPaintSoft;     // flou du fond, en sous-échantillons
uniform sampler2D tCellCat;   // couverture brute des familles 0–3 par case (moyenne par case)
uniform sampler2D tMoment;    // barycentre de la couverture des fleurs dans la case
uniform sampler2D tCellExtra; // extra par case (motif ancré en z)
uniform float uSdfDots;       // 1 : ronds des fleurs au rayon continu (distance signée)
uniform float uDotRows;       // ronds empilés par case
uniform vec2 uDotSize;        // diamètre du plus petit et du plus gros rond (part du pas de la trame)
uniform float uLongStroke;    // longueur des traits des rameaux et des brins (hauteurs de case ; 1 = atlas)
uniform float uStrokePx;      // épaisseur des traits (px)
#ifdef LONG_STROKES
uniform sampler2D tStroke;    // traits longs : résumé par case (passe STROKE_FRAG) ; compilé seulement s'ils sont actifs
#endif                        // (la passe finale est à la limite de 16 textures du GPU)
uniform sampler2D tAirC;      // « air » par case (solide, solide × lointain, intérieur dense de la couronne, z-buffer), linéaire
uniform float uStrokeLit;     // 0–1 : part de la lumière des traits des montagnes comptée derrière tout solide (couchant)
uniform float uInnerFloor;    // intérieur de la couronne : plancher = cette part de la luminosité du ciel derrière
uniform float uBodyOn;        // 1 : corps opaque (textmode bicolore : fond de case = matière de l'objet, silhouette nette)
uniform float uBacklitCam;    // 0–1 : la caméra regarde vers la lumière (plan horizontal)
// trame fine des fleurs (session 7 bis) : plusieurs ronds par case, chacun éclairé par la fleur qu'il couvre (lue dans
// le rendu de la scène, à la résolution des sous-échantillons) : l'arbre est plus fin que le décor
uniform float uFineRows;      // ronds empilés par case (0 = un rond par case, comme avant)
uniform sampler2D tFine;      // trame fine : (intensité, couverture des fleurs) par rond (passe FINE_FRAG)
uniform float uWarmGlyph;     // indice d'atlas du rond chaud (reflet), -1 = aucun
uniform float uSdfMoon;       // 1 : ronds de la lune et des étoiles au rayon continu (la lune glisse sans saut)
uniform vec3 uWarmColor;      // couleur des reflets chauds
${VIEW_DIR_GLSL}
${PALETTE_GLSL}
${GLYPH_PICK_GLSL}
layout(location = 0) out highp vec4 oColor;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// rond de fleur au rayon continu : r = demi-pas × diamètre (√intensité : surface ∝ lumière) ; au bord de la
// couronne, il glisse vers le barycentre des fleurs de la case (reste dans sa case) : silhouette nette
float sdfDot(ivec2 cell, float I, vec2 pIn) {
  vec2 cp = vec2(uCellPx);
  float rowH = cp.y / uDotRows;
  float pitch = min(cp.x, rowH);
  float r = 0.5 * pitch * mix(uDotSize.x, uDotSize.y, smoothstep(0.2, 0.9, I));
  float cf = texelFetch(tCellCat, cell, 0).x;
  vec2 off = vec2(0.0);
  if (cf > 1e-3 && cf < 0.9) {
    vec2 mm = texelFetch(tMoment, cell, 0).xy / cf;
    vec2 lim = max(vec2(cp.x, rowH) * 0.5 - r, vec2(0.0));
    off = clamp(mm * vec2(cp.x, cp.y) * 2.0 * (1.0 - cf), -lim, lim);
  }
  float k = min(floor(pIn.y / rowH), uDotRows - 1.0);
  vec2 c = vec2(0.5 * cp.x, (k + 0.5) * rowH) + off;
  return clamp(r - length(pIn - c) + 0.5, 0.0, 1.0);
}
// trait long d'une case (rameau ou brin) : famille 1 ou 2, en mode trait, glyphe de famille
bool isLongStroke(vec4 s, vec4 s2) {
  int f = int(s.y + 0.5);
  return (f == 1 || f == 2) && s2.z > 0.5 && s2.z < 1.5 && s.x > 0.5;
}
// règle : rien ne dessine plus sombre que ce qui est derrière. Une couleur plus sombre que le fond est relevée à
// la luminosité du fond (teinte gardée) : elle ne se voit plus que par sa teinte, jamais comme un trou sombre.
vec3 notDarker(vec3 c, vec3 behind) {
  float lb = dot(behind, vec3(0.2126, 0.7152, 0.0722)), lc = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return lc < lb ? (lc > 1e-4 ? c * (lb / lc) : behind) : c;
}
// couverture au point p (px, relatif au centre de la case) d'un trait long d'angle deg (degrés)
float strokeCov(float deg, vec2 p) {
  float a = radians(deg);
  vec2 dir = vec2(cos(a), sin(a));
  float h = 0.5 * uLongStroke * float(uCellPx.y) - 0.5 * uStrokePx;
  float t = clamp(dot(p, dir), -h, h);
  return clamp(0.5 * uStrokePx - length(p - dir * t) + 0.5, 0.0, 1.0);
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy) - uOffsetPx;
  vec2 cellF = (vec2(px) + 0.5) / vec2(uCellPx);
  vec2 uv = clamp(cellF / vec2(uGrid), 0.0, 1.0);
  vec3 dir = viewDir(uv);
  vec4 sky = texture(tSky, uv);
  vec4 glow = texture(tGlow, uv);
  // encre des glyphes solides : le fond sombre d'avant (fond + lueur d'horizon), sous le trait seulement
  float el = dir.y;
  float band = exp(-max(el + 0.01, 0.0) / 0.075) * smoothstep(-0.16, -0.01, el);
  vec2 hh = dir.xz / max(length(dir.xz), 1e-4);
  vec2 hs = uHzDir.xz / max(length(uHzDir.xz), 1e-4);
  vec3 ink = uBg + uHzColor * band * (0.3 + 0.7 * pow(max(0.5 + 0.5 * dot(hh, hs), 0.0), 2.0));
  // fond : le ciel tel qu'il est ; devant lui, la matière des reliefs (au pixel, bords doux, sans grille)
  vec4 bd = texture(tBackdrop, uv);
  vec3 col = sky.rgb * (1.0 - bd.a * uBackdrop) + bd.rgb * uBackdrop;
  float occF = 0.0; // z-buffer : couronne ou bois opaques ici (fond doux)
  // lumière du soleil bas : elle fait partie de ce qui est derrière (session 7). Les reliefs la cachent (couverture de
  // la passe arrière-plan, calculée même sans fond : opacité ≥ 0,7 même au plus lointain) ; les solides proches la
  // cachent par leur fond doux opaque (z-buffer), plus par un masque posé autour d'eux : ce masque assombrissait le
  // ciel juste au bord de la couronne (liseré sombre en contre-jour), et le plancher des bords ne la comptait pas
  float hills = clamp(bd.a / 0.7, 0.0, 1.0);
  vec3 sunL = texture(tSkyLight, uv).rgb;
  col += sunL * (1.0 - hills);
  // fond doux : la couleur atténuée de chaque objet (au pixel, 4 prises décalées, bords doux)
  {
    vec2 tp = uPaintSoft / vec2(textureSize(tPaint, 0));
    vec4 pt = 0.25 * (texture(tPaint, uv + vec2(-0.5, -0.5) * tp) + texture(tPaint, uv + vec2(0.5, -0.5) * tp)
                    + texture(tPaint, uv + vec2(-0.5, 0.5) * tp) + texture(tPaint, uv + vec2(0.5, 0.5) * tp));
    // z-buffer (session 7) : là où la couronne ou le bois couvrent une part significative de la case (champ par case
    // lissé entre les centres), le fond doux est opaque : rien de ce qui est derrière ne passe, ni ciel ni montagne
    vec4 airP = texture(tAirC, uv);
    occF = smoothstep(0.3, 0.7, airP.a);
    vec3 pc = pt.a > 1e-3 ? pt.rgb / pt.a : col;
    // intérieur de la couronne ou du bois (cette case et ses 8 voisines couvertes) : opaque partout, même entre deux
    // grappes (là où le fond doux s'amincit, sa couleur est prise un peu plus loin : lue à faible couverture, en 8 bits,
    // elle tombe au noir)
    float inner = occF * airP.b;
    if (occF > 0.0 && pt.a < 0.3) {
      vec2 tw = 2.5 * tp;
      vec4 pw = 0.25 * (texture(tPaint, uv + vec2(-1.0, -1.0) * tw) + texture(tPaint, uv + vec2(1.0, -1.0) * tw)
                      + texture(tPaint, uv + vec2(-1.0, 1.0) * tw) + texture(tPaint, uv + vec2(1.0, 1.0) * tw));
      if (pw.a > 1e-3) pc = mix(pw.rgb / pw.a, pc, pt.a > 1e-3 ? smoothstep(0.1, 0.3, pt.a) : 0.0);
      else if (pt.a <= 1e-3) inner = 0.0;
    }
    // (seulement devant le ciel et le fond des montagnes : le sol, lui, n'est devant rien)
    float front = max(bd.a, smoothstep(-0.03, 0.0, dir.y));
    // opacité : franche devant le ciel et les montagnes (couverture locale passée par un seuil adouci) ; un vrai trou
    // du feuillage montre l'arrière-plan tel qu'il est, sans voile rose ; le sol garde son fondu d'avant. Dans une case
    // couverte, la moindre présence du fond doux suffit (pas de jour entre les grappes) ; hors de la silhouette réelle
    // (aucun fond doux), rien n'est peint : le champ par case ne déborde pas en escalier
    float A = max(max(inner, occF * smoothstep(0.02, 0.12, pt.a)), mix(pt.a, smoothstep(0.15, 0.45, pt.a), front));
    // règle « rien de plus sombre que derrière » : la couleur du fond doux est relevée à la luminosité de ce qui est
    // derrière, mais seulement hors de l'intérieur dense de la couronne et du bois (bord de la silhouette, bord d'un
    // trou, ~1,5 case). À l'intérieur, elle garde sa propre couleur : un plancher pris pixel par pixel sur ce qui est
    // derrière y redessinait la silhouette des montagnes (couronne « transparente »). Derrière une montagne, c'est sa
    // matière ET la lumière de ses traits (au couchant, uStrokeLit, jusqu'à 2 × ; masque de bord flouté)
    // (la lumière des traits compte partout où le plancher s'applique : il ne joue plus qu'au bord). Mesuré sur les
    // captures sans arbre : une case de montagne vaut en moyenne 1,6 × sa matière (médiane ; 1,9 au 9e décile), de jour
    // comme au couchant ; au-delà, le bord de la couronne s'allume en anneau rose plus clair que ce qui est derrière
    if (uBodyOn > 0.5) {
      // corps opaque : le fond de chaque case est la matière de l'objet de devant ; silhouette nette, anticrénelée au
      // pixel (seuil de la couverture lissée), sans halo ni anneau relevé ; un trou montre l'arrière-plan tel quel.
      // Aucun liseré sombre possible : un pixel de bord ne mêle que le corps et ce qui est derrière.
      // contre-jour (soleil bas devant la caméra) : le corps de la couronne et du bois passe un peu à l'ombre (on voit
      // sa face non éclairée). Essayé et retiré : un liseré doré sur ses bords (contour néon, « masque »)
      float cj = uBacklitCam * smoothstep(0.02, 0.25, lum(uBacklight));
      pc *= mix(1.0, 0.72, cj * occF);
      float w = max(fwidth(pt.a) * 0.7, 0.03);
      float Ab = max(inner, smoothstep(0.5 - w, 0.5 + w, pt.a));
      col = mix(col, pc, mix(A, Ab, front)); // (le sol, devant rien, garde son fondu)
    } else {
      // (voile d'avant, corps coupé : plancher de bord ; calculé seulement ici, 4 prises de moins par pixel)
      vec3 behindF = col + bd.rgb * uBackdrop * (0.9 + 0.3 * uStrokeLit);
      // (le masque de bord tombe à 0 juste à l'extérieur de la silhouette, où le flou déborde : là, hors des cases
      // couvertes, le plancher s'applique toujours)
      // (et, hors des cases couvertes, partout où le fond doux s'amincit : sa couleur y est la plus sombre)
      // Le poids du bord est lissé sur ~2 cases (4 prises du champ par case) : lu tel quel, il dessinait des anneaux et
      // des plaques en escalier, calés sur la grille, entre le bord relevé et l'intérieur
      vec2 cs = 1.0 / vec2(textureSize(tAirC, 0));
      float bS = 0.25 * (texture(tAirC, uv + vec2(-0.9, -0.9) * cs).b + texture(tAirC, uv + vec2(0.9, -0.9) * cs).b
                       + texture(tAirC, uv + vec2(-0.9, 0.9) * cs).b + texture(tAirC, uv + vec2(0.9, 0.9) * cs).b);
      float floorW = max(1.0 - occF * min(bS, airP.b + 0.25), (1.0 - smoothstep(0.3, 0.6, pt.a)) * (1.0 - occF));
      // intérieur : relevé vers une part du seul ciel (lisse : aucune forme de montagne), pas jusqu'à lui (la couronne
      // reste plus soutenue que le ciel en contre-jour, sans rose délavé) ; bord : jusqu'à ce qui est derrière
      // (sans le halo du soleil : la couronne n'y blanchit pas ; partout où la couronne ou le bois couvrent, qu'une
      // montagne soit derrière ou non : sinon l'intérieur changeait au passage de la crête)
      vec3 pcIn = mix(pc, notDarker(pc, sky.rgb * uInnerFloor), occF);
      col = mix(col, mix(pcIn, notDarker(pcIn, behindF), front * floorW), A);
    }
  }
  // masque des rayons : solides proches, serré sur la silhouette (air par case, bilinéaire)
  vec4 airC = texture(tAirC, uv);
  float near = smoothstep(0.3, 0.7, airC.r - 0.85 * airC.g);
  // voile de brume : bande basse, devant le lointain (ciel bas, pied des reliefs) ; sans masque
  float veil = exp(-abs(el - uVeil.x) / max(uVeil.y, 1e-3));
  vec3 veilCol = mix(uVeilColor, sky.rgb * length(uVeilColor) * 2.2, uHazeSky);
  col += veilCol * veil * (1.0 - occF); // pas devant la couronne ni le bois : ils sont tout près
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
    // dans le ciel et un peu dans la brume lointaine, jamais devant le relief lui-même (masque doux)
    col += uRayColor * pow(r.r, 1.6) * fall * beams * away * (1.0 - near) * (1.0 - 0.75 * hills);
  }
  hazeNow = mix(uHaze, sky.rgb * 1.6, uHazeSky * 0.6);
  ivec2 size = uGrid * uCellPx;
  if (px.x >= 0 && px.y >= 0 && px.x < size.x && px.y < size.y) {
    ivec2 cell = px / uCellPx;
    ivec2 inPx = px - cell * uCellPx;
    vec4 st = texelFetch(tState, cell, 0);
    vec4 st2 = texelFetch(tState2, cell, 0);
    // pétale : dessiné par-dessus la famille de fond de la case (qui garde son glyphe)
    float pw = st.w;
    bool hasPetal = isPetal(pw);
    if (hasPetal) st.w = -1.0;
    float g = pickGlyph(st, st2);
    float a = 0.0, warm = 0.0;
    ivec2 src = cell; // case dont la forme couvre ce pixel
    bool longOn = uLongStroke > 1.001;
    float fineI = -1.0;
    // (une case vide porte la famille 0 par défaut : sans le test de couverture solide, la trame tournait sur tout
    // l'écran et faisait tomber le couchant sous pluie à 30 i/s)
    if (uFineRows > 0.5 && uSdfDots > 0.5 && int(st.y + 0.5) == 0 && (g >= 0.0 || st2.w > 0.1)) {
      // trame fine : uFineRows ronds par case, pas presque carré ; rayon et éclat de chacun pris sur les fleurs qu'il
      // couvre (moyenne des sous-échantillons de sa rangée) : continu, sans palier, sans case qui bascule
      vec2 pIn = vec2(inPx) + 0.5;
      float rowH = float(uCellPx.y) / uFineRows;
      float kr = min(floor(pIn.y / rowH), uFineRows - 1.0);
      vec2 c = vec2(0.5 * float(uCellPx.x), (kr + 0.5) * rowH);
      vec2 fd = texelFetch(tFine, ivec2(cell.x, cell.y * int(uFineRows + 0.5) + int(kr)), 0).rg;
      float cover = fd.y;
      if (cover > 0.15) {
        fineI = fd.x;
        float pitch = min(float(uCellPx.x), rowH);
        // (diamètre de 0,3 à 0,95 du pas : dans la lumière, les ronds se touchent presque et portent le modelé)
        float r = 0.5 * pitch * mix(0.3, 0.95, smoothstep(0.15, 0.9, fineI)) * smoothstep(0.15, 0.75, cover); // (fondu large : pas de rond qui naît d'un coup au bord d'une grappe)
        a = clamp(r - length(pIn - c) + 0.5, 0.0, 1.0);
      }
    } else if (g >= 0.0 && !(longOn && isLongStroke(st, st2))) {
      int fdot = int(st.y + 0.5);
      if ((uSdfDots > 0.5 && fdot == 0) || (uSdfMoon > 0.5 && fdot == 3)) {
        a = sdfDot(cell, st.z, vec2(inPx) + 0.5);
        warm = abs(g - uWarmGlyph) < 0.5 ? 1.0 : 0.0;
      } else {
        vec3 t = texelFetch(tAtlas, ivec2(int(g + 0.5) * uCellPx.x + inPx.x, inPx.y), 0).rgb;
        a = t.r;
        warm = t.r > 0.0 ? clamp((t.r - t.b) / t.r, 0.0, 1.0) : 0.0; // rond chaud : dessiné en jaune
      }
    }
#ifdef LONG_STROKES
    if (longOn && texelFetch(tStroke, cell, 0).b > 0.5) {
      // traits longs : ceux des cases voisines peuvent passer sur ce pixel
      vec2 pc = vec2(px) + 0.5;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        ivec2 q = cell + ivec2(i, j);
        if (q.x < 0 || q.y < 0 || q.x >= uGrid.x || q.y >= uGrid.y) continue;
        vec4 k = texelFetch(tStroke, q, 0);
        if (k.r < 0.5) continue;
        float cv = strokeCov(k.g * 200.0 - 10.0, pc - (vec2(q) + 0.5) * vec2(uCellPx));
        if (cv > a) { a = cv; src = q; warm = 0.0; }
      }
      if (src != cell) { st = texelFetch(tState, src, 0); st2 = texelFetch(tState2, src, 0); }
    }
#endif
    if (a > 0.0) {
      {
        vec4 aux = texelFetch(tAux, src, 0);
        bool petal = isPetal(st.w);
        float dI = fineI >= 0.0 ? fineI : st.z; // trame fine : la lumière de la fleur sous ce rond
        vec3 gc = petal ? petalColor(aux.x, st.z, st.w > 5.5) : cellColor(int(st.y + 0.5), aux.x, dI, aux.w);
        float glare = sky.a;
        // ronds des fleurs : l'éclat suit la lumière (plus contrasté que la couleur seule), comme leur taille
        if (int(st.y + 0.5) == 0 && !petal) gc *= fineI >= 0.0 ? mix(0.5, 1.0, smoothstep(0.15, 0.9, dI)) : mix(0.6, 1.1, smoothstep(0.2, 0.9, dI));
        // reflet chaud : quelques ronds des fleurs, les plus éclairés, tirent vers l'or
        gc = mix(gc, uWarmColor * (0.8 + 0.4 * st.z), warm * 0.8);
        // éblouissement : près du soleil, les glyphes s'éclaircissent et blanchissent un peu
        gc = mix(gc, gc * 1.25 + uGlare, glare);
        if (petal) {
          // un pétale qui traverse la lumière s'allume (doré-rose)
          gc += uBacklight * uPetalSpark * glare * (0.5 + 0.5 * (1.0 - near));
        } else {
          // liseré de contre-jour : une case solide au bord du ciel (masque flouté < 1) près du soleil
          float edge = clamp((1.0 - glow.a) * 1.6, 0.0, 1.0) * st2.w;
          float wrap = clamp(edge * glare * 2.3, 0.0, 1.0);
          gc = mix(gc, uBacklight * (0.55 + 0.6 * lum(gc)) + gc * 0.35, wrap * step(0.001, dot(uBacklight, uBacklight)));
        }
        // trait d'un solide : opaque, posé sur l'encre du fond sombre d'avant (le rose ne délave pas sur un ciel
        // clair), mais jamais plus sombre que ce qui est derrière lui ; étoiles et nuages s'ajoutent au ciel
        int fam = int(st.y + 0.5);
        vec3 gcol = gc * (1.0 + aux.z * uFlashGain);
        if (petal || fam == 3 || fam == 8) col += a * gcol;
        else col = mix(col, notDarker(ink + gcol, col), a);
      }
    }
    if (hasPetal) {
      // pétale en vol ou posé : par-dessus le fond de la case, ajouté (il s'allume dans la lumière)
      float gp = uOrientedGlyph[int(petalGlyphOf(pw))];
      float ap = texelFetch(tAtlas, ivec2(int(gp + 0.5) * uCellPx.x + inPx.x, inPx.y), 0).r;
      if (ap > 0.0) {
        vec4 aux = texelFetch(tAux, cell, 0);
        vec3 pcol = petalColor(aux.x, petalI(pw), petalLying(pw));
        pcol = mix(pcol, pcol * 1.25 + uGlare, sky.a);
        pcol += uBacklight * uPetalSpark * sky.a * (0.5 + 0.5 * (1.0 - near));
        col += ap * pcol;
      }
    }
  }
  col += glow.rgb * uGlow;
  oColor = vec4(col, 1.0);
}`;

// Sonde de test : indice de glyphe (+1), catégorie, pétale (+1) par case, en octets lisibles.
// uMode 1 : couleur réelle du glyphe (même calcul que la passe finale, sans éblouissement), pour vérifier les couleurs.
// uMode 2 : profondeur linéaire de la famille affichée, en cm sur 24 bits (0 = ciel).
// uMode 3 : couverture brute (moyenne par case, avant tout maintien) des fleurs et de la famille affichée,
//          et case source de la mémoire dans l'image précédente (dx + 9, dy + 9 ; 0 = décision neuve).
export const PROBE_FRAG = /* glsl */ `
uniform sampler2D tState;
uniform sampler2D tState2;
uniform sampler2D tAux;
uniform sampler2D tCellCat;
uniform sampler2D tCellCat2;
uniform sampler2D tCellCat3;
uniform sampler2D tState3;
uniform int uMode;
${PALETTE_GLSL}
${GLYPH_PICK_GLSL}
${CELL_DEPTH_GLSL}
layout(location = 0) out highp vec4 oColor;
void main() {
  hazeNow = uHaze;
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 st = texelFetch(tState, cell, 0);
  float g = pickGlyph(st, texelFetch(tState2, cell, 0));
  int fam = int(st.y + 0.5);
  if (uMode == 2) {
    float d = cellDepth(cell, fam);
    float cm = d < 0.0 ? 0.0 : clamp(floor(d * 100.0 + 0.5), 1.0, 16777215.0);
    float b2 = floor(cm / 65536.0), r = cm - b2 * 65536.0, b1 = floor(r / 256.0), b0 = r - b1 * 256.0;
    oColor = vec4(b0, b1, b2, 255.0) / 255.0;
    return;
  }
  if (uMode == 5) {
    // couverture brute (moyenne par case) des fleurs et du bois : mesure d'occlusion (session 7)
    vec4 c = texelFetch(tCellCat, cell, 0);
    oColor = vec4(clamp(c.x, 0.0, 1.0), clamp(c.y, 0.0, 1.0), 0.0, 1.0);
    return;
  }
  if (uMode == 4) {
    // intensité de la case (après débruitage), 16 bits
    float v = floor(clamp(st.z, 0.0, 1.0) * 65535.0 + 0.5);
    oColor = vec4(mod(v, 256.0), floor(v / 256.0), 0.0, 255.0) / 255.0;
    return;
  }
  if (uMode == 3) {
    vec4 c = texelFetch(tCellCat, cell, 0), c2 = texelFetch(tCellCat2, cell, 0), c3 = texelFetch(tCellCat3, cell, 0);
    float w = fam < 4 ? c[fam] : (fam < 8 ? c2[fam - 4] : c3[fam - 8]);
    float link = texelFetch(tState3, cell, 0).w;
    float lx = link > 0.5 ? mod(link - 1.0, 17.0) + 1.0 : 0.0, ly = link > 0.5 ? floor((link - 1.0) / 17.0) + 1.0 : 0.0;
    oColor = vec4(clamp(c.x, 0.0, 1.0), clamp(w, 0.0, 1.0), lx / 255.0, ly / 255.0);
    return;
  }
  if (uMode == 1) {
    vec4 aux = texelFetch(tAux, cell, 0);
    vec3 gc = g < 0.0 ? vec3(0.0) : isPetal(st.w) ? petalColor(aux.x, petalI(st.w), petalLying(st.w)) : cellColor(int(st.y + 0.5), aux.x, st.z, aux.w);
    oColor = vec4(clamp(gc, 0.0, 1.0), 1.0);
  } else {
    oColor = vec4((g + 1.0) / 255.0, st.y / 255.0, isPetal(st.w) ? (petalGlyphOf(st.w) + 1.0) / 255.0 : 0.0, 1.0);
  }
}`;
