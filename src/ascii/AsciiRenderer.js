// Traduction d'une scène three.js en caractères, entièrement sur GPU.
// Module indépendant : il ne connaît que le contrat de asciiMaterial.js.
//
//   scène ──(MRT ×6, sous-échantillonnée SS×SS par case)──► moyenne par case (+ barycentre des bords)
//        ──► catégorie, palier choisi par l'encre, trait orienté / contour, variante ancrée, masque solide (ping-pong)
//        ──► halo (source + flou H+V à pas constant en pixels) et « air » (masque solide, lointain, nuages)
//        ──► ciel (fonction de la scène, 2× la résolution des cases) + lumière du soleil à part ──► rayons (au couchant)
//        ──► arrière-plan (option : objets d'un calque choisi par la scène, MSAA, 2× la résolution des cases)
//        ──► fond doux (couleur atténuée de chaque objet, à la résolution des sous-échantillons)
//        ──► glyphes et formes dessinées à l'écran sur le ciel tel qu'il est (et la matière de l'arrière-plan,
//            et le fond doux), voile, rayons, halo
import * as THREE from 'three';
import { buildGlyphAtlas } from './glyphAtlas.js';
import {
  FULLSCREEN_VERT, DOWNSAMPLE_FRAG, STATE_FRAG, GLOW_SRC_FRAG, GLOW_H_FRAG, GLOW_V_FRAG, COMPOSITE_FRAG, PROBE_FRAG,
  RAYS_FRAG, PAINT_FRAG, STROKE_FRAG, FINE_FRAG, DEFAULT_SKY_GLSL, skyFrag,
  CATS, MAX_LEVELS, MAX_VARIANTS, ORIENTED_GLYPHS, CONTOUR_GLYPHS,
} from './shaders.js';

export { ASCII_OUTPUT_GLSL, asciiShaderMaterial } from './asciiMaterial.js';
export { CATS };

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const ORTHO = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// taille de case de référence (px CSS) pour le rayon du halo : celle de la grille d'origine (12 px)
const GLOW_REF_CELL = [7, 14];

class Pass {
  constructor(fragmentShader, uniforms, defines = {}) {
    this.uniforms = uniforms;
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(TRI, this.material);
    this.mesh.frustumCulled = false;
  }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, ORTHO);
  }
}

/** '#rrggbb' → Vector3 en valeurs sRGB directes (pas de conversion linéaire : on écrit tel quel à l'écran). */
export function hexToVec3(hex, out = new THREE.Vector3()) {
  const n = parseInt(hex.slice(1), 16);
  return out.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function makeTarget(w, h, { count = 1, type = THREE.HalfFloatType, filter = THREE.NearestFilter, depth = false, samples = 0 } = {}) {
  // profondeur lisible (reprojection, sondes de test) : texture plutôt que simple tampon
  const depthTexture = depth && !samples ? new THREE.DepthTexture(w, h, THREE.UnsignedIntType) : null;
  if (depthTexture) depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
  return new THREE.WebGLRenderTarget(w, h, {
    depthTexture,
    count,
    samples,
    type,
    format: THREE.RGBAFormat,
    minFilter: filter,
    magFilter: filter,
    depthBuffer: depth,
    stencilBuffer: false,
    generateMipmaps: false,
  });
}

const _v4 = new THREE.Vector4();
const fill = (arr, n, def) => Array.from({ length: n }, (_, i) => (arr && arr[i] !== undefined ? arr[i] : def));

export class AsciiRenderer {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {object} o
   *   fontSize, fontFamily, fontWeight, lineHeight
   *   ramps           : une rampe par catégorie (tableau de paliers, chacun tableau de caractères ; palier 0 = vide),
   *                     rangée automatiquement par encre mesurée
   *   familyGlyphs    : par catégorie, 4 traits [horizontal, \\, |, /] (null = aucun ; '' dans la liste = rampe)
   *   lineCov         : par catégorie, couverture sous laquelle un trait remplace la rampe (1.01 = toujours permis)
   *   contourGlyphs   : 8 glyphes de contour de la couronne [haut, haut-droite, droite, bas-droite, bas, bas-gauche, gauche, haut-gauche]
   *   orientedGlyphs  : 6 glyphes de pétale [horizontal, \\, |, /, biais, face] ; groundGlyphs : 4 glyphes plats (posés)
   *   palette         : { background, haze, categories: [[ombre/a, b, lumière] …] } en '#rrggbb'
   *   par catégorie   : hystK (multiplicateur d'hystérésis), priority, tintAmount, gain, dim, lightAmount, glowWeight, exposure, occluders
   *   supersample, hysteresis, glow, exposure, gamma, aerial, hazeI, inkGamma, inkMix, orientedMinI, flashGlow, flashGain
   */
  constructor(renderer, o) {
    this.renderer = renderer;
    this.o = {
      supersample: 3, hysteresis: 0.2, hystAbs: 0.03, glow: 0.35, exposure: 1, gamma: 1,
      fontWeight: 'normal', aerial: 1, hazeI: 0.16, inkGamma: 0.5, inkMix: 0.6, lineMin: 0.45,
      orientedCategory: 0, orientedDominance: 0.55, orientedMinCov: 0.06, orientedCrowd: 1.6, orientedMinI: 0.2,
      flashGlow: 1.4, flashGain: 0.6, denoise: 0.3,
      // stabilisation (mémoire qui suit la scène) : maintien de famille, hystérésis de variante (0,5 = aucune),
      // de trait (multiplicateur) et de contour ; écart relatif de profondeur toléré pour garder le lien
      famKeep: 0.7, flowerKeep: 0.1, varKeep: 1.2, lineHystK: 2, contourHyst: 0.08, linkTol: 0.2,
      // formes dessinées (session 6) : voir SHAPES dans le bloc de réglages ; cellWidth 0 = largeur de la police
      shapes: { dot: [0.3, 0.45, 0.6, 0.75, 0.9], dotRows: 1, dash: [0.45, 0.7, 0.95], stroke: 0.28, sdfDots: false, longStroke: 1, byShape: false },
      cellWidth: 0, paintStrength: 0, paintSoftness: 1, warmColor: '#ffd29a',
      // choix par la forme : candidats par famille (null = aucun), exposant de contraste, marge de maintien
      shapeCandidates: [], shapeContrast: 1.6, shapeKeep: 0.25,
      dotBand: 0.05, // ronds au rayon continu : zone morte de l'intensité affichée
      sdfMoon: true, // lune (et étoiles) en ronds au rayon continu : la lune glisse au pixel près, sans saut de palier
      ...o,
    };
    const O = this.o;
    O.priority = fill(O.priority, CATS, 1);
    O.tintAmount = fill(O.tintAmount, CATS, 0.25);
    O.gain = fill(O.gain, CATS, 1);
    O.dim = fill(O.dim, CATS, 0.55);
    O.lightAmount = fill(O.lightAmount, CATS, 0);
    O.glowWeight = fill(O.glowWeight, CATS, 1);
    O.catExposure = fill(O.catExposure, CATS, 1);
    O.occluders = fill(O.occluders, CATS, 1);
    O.lineCov = fill(O.lineCov, CATS, 0);
    O.hystK = fill(O.hystK, CATS, 1);
    O.lineMinK = fill(O.lineMinK, CATS, 1);
    O.paintAmount = fill(O.paintAmount, CATS, 0);
    this.cols = 1; this.rows = 1; this.dpr = 0;
    this.atlas = null;
    this.reset = true;

    const gl = renderer.getContext();
    this.maxDrawBuffers = gl.getParameter(gl.MAX_DRAW_BUFFERS);
    if (this.maxDrawBuffers < 7) console.warn(`[sakura] carte graphique limitée à ${this.maxDrawBuffers} sorties simultanées (7 attendues) : le rendu peut être incomplet`);

    const palette = {
      uCatA: { value: Array.from({ length: CATS }, () => new THREE.Vector3()) },
      uCatB: { value: Array.from({ length: CATS }, () => new THREE.Vector3()) },
      uCatL: { value: Array.from({ length: CATS }, () => new THREE.Vector3()) },
      uLightAmt: { value: O.lightAmount.slice() },
      uGain: { value: O.gain.slice() },
      uDim: { value: O.dim.slice() },
      uTintAmt: { value: O.tintAmount.slice() },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uTintShadow: { value: new THREE.Vector3(1, 1, 1) },
      uHaze: { value: new THREE.Vector3(0.3, 0.33, 0.4) },
    };
    this.paletteUniforms = palette;
    this.rampTex = new THREE.DataTexture(new Float32Array(MAX_VARIANTS * CATS * MAX_LEVELS * 4), MAX_VARIANTS, CATS * MAX_LEVELS, THREE.RGBAFormat, THREE.FloatType);
    this.rampTex.minFilter = this.rampTex.magFilter = THREE.NearestFilter;
    const glyphU = {
      tRamp: { value: this.rampTex },
      uOrientedGlyph: { value: new Array(ORIENTED_GLYPHS).fill(0) },
      // traits et contour (mêmes tableaux que la passe d'état) : fond reconstruit sous un pétale
      uFamGlyphP: { value: new Array(CATS * 4).fill(-1) },
      uContourP: { value: new Array(CONTOUR_GLYPHS).fill(-1) },
    };
    this.glyphUniforms = glyphU;
    const gridI = { value: [1, 1] };
    this.gridI = gridI;
    const levels = { value: new Array(CATS).fill(2) };
    const v4 = (a, i) => new THREE.Vector4(a[i], a[i + 1], a[i + 2], a[i + 3]);

    // profondeur par case (passe d'état, sondes) : cibles de la scène à la résolution des sous-échantillons
    this.depthUniforms = {
      tDepth: { value: null }, tSCat: { value: null }, tSCat2: { value: null }, tSCat3: { value: null },
      uSS: { value: 2 }, uNear: { value: 0.1 }, uFar: { value: 260 },
    };
    this.down = new Pass(DOWNSAMPLE_FRAG, {
      tData: { value: null }, tCat: { value: null }, tOriented: { value: null }, tCat2: { value: null }, tExtra: { value: null }, tCat3: { value: null },
      uSS: { value: 3 }, uSrcSize: { value: [1, 1] },
    });
    this.state = new Pass(STATE_FRAG, {
      tData: { value: null }, tCat: { value: null }, tCat2: { value: null }, tCat3: { value: null }, tOriented: { value: null },
      tExtra: { value: null }, tMoment: { value: null }, tPrev: { value: null }, tPrev2: { value: null }, tPrev3: { value: null },
      tRamp: { value: this.rampTex },
      uCamWorld: { value: new THREE.Matrix4() }, uProjK: { value: new THREE.Vector2(1, 1) },
      uPrevView: { value: new THREE.Matrix4() }, uPrevProj: { value: new THREE.Matrix4() },
      uLinkTol: { value: O.linkTol },
      uGrid: gridI, uLevels: levels, uExpo: { value: O.catExposure.slice() },
      uHyst: { value: O.hysteresis }, uHystAbs: { value: O.hystAbs }, uHystK: { value: O.hystK.slice() },
      uExposure: { value: O.exposure }, uGamma: { value: O.gamma }, uReset: { value: 1 },
      uPrioA: { value: v4(O.priority, 0) }, uPrioB: { value: v4(O.priority, 4) }, uPrioC: { value: v4(O.priority, 8) },
      uOrientedCategory: { value: O.orientedCategory },
      uOrientedDominance: { value: O.orientedDominance },
      uOrientedMinCov: { value: O.orientedMinCov },
      uOrientedMinI: { value: O.orientedMinI },
      uOrientedCrowd: { value: O.orientedCrowd },
      uOccA: { value: v4(O.occluders, 0) }, uOccB: { value: v4(O.occluders, 4) }, uOccC: { value: v4(O.occluders, 8) },
      uFamGlyph: { value: new Array(CATS * 4).fill(-1) },
      uLineCov: { value: O.lineCov.slice() },
      uLineMin: { value: O.lineMin },
      uLineMinK: { value: O.lineMinK.slice() },
      uContour: { value: new Array(CONTOUR_GLYPHS).fill(-1) },
      uAerial: { value: O.aerial },
      uHazeI: { value: O.hazeI },
      uDenoise: { value: O.denoise },
      uFamKeep: { value: O.famKeep }, uFlowerKeep: { value: O.flowerKeep }, uVarKeep: { value: O.varKeep },
      uLineHystK: { value: O.lineHystK }, uContourHyst: { value: O.contourHyst },
      uByShape: { value: O.shapes.byShape ? 1 : 0 }, tShapeTab: { value: null },
      uShapeContrast: { value: O.shapeContrast }, uShapeKeep: { value: O.shapeKeep },
      uDotBand: { value: O.shapes.sdfDots ? O.dotBand : 0 },
      uBehind: { value: 1 }, uBehindCov: { value: 0 }, uOccCov: { value: O.occlusion ?? 0.5 }, uFineRowsS: { value: O.shapes.fineRows ?? 0 }, uFamLum: { value: new Array(CATS).fill(0.5) },
      uTint: palette.uTint, uTintAmt: palette.uTintAmt,
      ...this.depthUniforms,
    });
    this.glowSrc = new Pass(GLOW_SRC_FRAG, {
      tState: { value: null }, tState2: { value: null }, tAux: { value: null },
      uGlowW: { value: O.glowWeight.slice() }, uFlashGlow: { value: O.flashGlow }, uPetalGlowBoost: { value: 0 }, ...palette,
      tCellCat: { value: null }, uOccCov: { value: O.occlusion ?? 0.5 }, uFineRows: { value: O.shapes.fineRows ?? 0 },
    });
    this.glowH = new Pass(GLOW_H_FRAG, { tSrc: { value: null }, uGrid: gridI, uStep: { value: 1 } });
    this.glowV = new Pass(GLOW_V_FRAG, { tSrc: { value: null }, uGrid: gridI, uStep: { value: 1 } });
    const view = { uInvVP: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() } };
    this.viewUniforms = view;
    this.composite = new Pass(COMPOSITE_FRAG, {
      tState: { value: null }, tState2: { value: null }, tAux: { value: null }, tGlow: { value: null }, tAtlas: { value: null },
      tSky: { value: null }, tSkyLight: { value: null }, tRays: { value: null },
      tBackdrop: { value: null }, uBackdrop: { value: 1 },
      uCellPx: { value: [1, 1] }, uOffsetPx: { value: [0, 0] }, uGrid: gridI,
      uBg: { value: new THREE.Vector3() }, uGlow: { value: O.glow }, uFlashGain: { value: O.flashGain },
      uHzColor: { value: new THREE.Vector3() }, uHzDir: { value: new THREE.Vector3(1, 0, 0) },
      uVeilColor: { value: new THREE.Vector3() }, uVeil: { value: new THREE.Vector2(0.01, 0.02) }, uHazeSky: { value: 0 },
      uRayColor: { value: new THREE.Vector3() }, uRayDir: { value: new THREE.Vector3(0, 1, 0) }, uSunUV: { value: new THREE.Vector2() },
      uGlare: { value: new THREE.Vector3() }, uBacklight: { value: new THREE.Vector3() }, uPetalSpark: { value: 0 },
      ...view, ...palette, ...glyphU,
    }, O.shapes.longStroke > 1.001 ? { LONG_STROKES: 1 } : {});
    // fond doux : mêmes couleurs de famille que les glyphes
    this.paint = new Pass(PAINT_FRAG, {
      tData: { value: null }, tCat: { value: null }, tCat2: { value: null }, tCat3: { value: null }, tOriented: { value: null }, tExtra: { value: null },
      uPaintAmt: { value: O.paintAmount.slice() }, uPaintStrength: { value: O.paintStrength }, uBody: { value: O.body ?? 0 },
      uExpo: this.state.uniforms.uExpo, uExposure: this.state.uniforms.uExposure, uAerial: this.state.uniforms.uAerial,
      ...palette,
    });
    const cu0 = this.composite.uniforms;
    Object.assign(cu0, {
      tPaint: { value: null }, uPaintSoft: { value: O.paintSoftness },
      tCellCat: { value: null }, tMoment: { value: null }, tCellExtra: { value: null },
      uSdfDots: { value: O.shapes.sdfDots ? 1 : 0 }, uDotRows: { value: O.shapes.dotRows },
      uDotSize: { value: new THREE.Vector2(O.shapes.dot[0], O.shapes.dot[O.shapes.dot.length - 1]) },
      uLongStroke: { value: O.shapes.longStroke }, uStrokePx: { value: 1 }, uWarmGlyph: { value: -1 }, tStroke: { value: null }, tAirC: { value: null }, uStrokeLit: { value: 0 }, uInnerFloor: { value: O.innerFloor ?? 0.5 }, uBodyOn: { value: (O.body ?? 0) > 0 ? 1 : 0 }, uBacklitCam: { value: 0 },
      uFineRows: { value: O.shapes.fineRows ?? 0 }, tFine: { value: null },
      uWarmColor: { value: hexToVec3(O.warmColor) }, uSdfMoon: { value: O.sdfMoon ? 1 : 0 },
    });
    this.fine = new Pass(FINE_FRAG, { tScene: { value: null }, tSceneCat: { value: null }, uSSf: { value: 2 },
      uFineRows: { value: Math.max(1, O.shapes.fineRows ?? 0) }, uFineExpo: { value: 1 } });
    this.stroke = new Pass(STROKE_FRAG, { tState: { value: null }, tState2: { value: null }, tCellExtra: { value: null }, uGrid: gridI });
    this.rays = new Pass(RAYS_FRAG, { tAir: { value: null }, uSunUV: this.composite.uniforms.uSunUV, uAspect: { value: 1 }, uGrid: gridI });
    this.sunDir = new THREE.Vector3(0, -1, 0); // direction du soleil (monde), pour les rayons
    this.rayColor = new THREE.Vector3();
    const cu = this.composite.uniforms;
    this.setSky(DEFAULT_SKY_GLSL, { uBg: cu.uBg, uHzColor: cu.uHzColor, uHzDir: cu.uHzDir });
    this.probe = new Pass(PROBE_FRAG, {
      tState: { value: null }, tState2: { value: null }, tAux: { value: null }, uMode: { value: 0 },
      tCellCat: { value: null }, tCellCat2: { value: null }, tCellCat3: { value: null }, tState3: { value: null },
      ...glyphU, ...palette, ...this.depthUniforms,
    });

    this.setPalette(O.palette);
  }

  /** Change la palette : { background, haze, categories: [[a, b, lumière?], …] }. */
  setPalette(p) {
    this.o.palette = p;
    p.categories.forEach(([a, b, l], i) => {
      hexToVec3(a, this.paletteUniforms.uCatA.value[i]);
      hexToVec3(b, this.paletteUniforms.uCatB.value[i]);
      hexToVec3(l || a, this.paletteUniforms.uCatL.value[i]);
      const A = this.paletteUniforms.uCatA.value[i], B = this.paletteUniforms.uCatB.value[i];
      this.state.uniforms.uFamLum.value[i] = 0.5 * (0.2126 * (A.x + B.x) + 0.7152 * (A.y + B.y) + 0.0722 * (A.z + B.z));
    });
    if (p.haze) hexToVec3(p.haze, this.paletteUniforms.uHaze.value);
    this.setBackground(p.background);
  }

  setBackground(hexOrVec) {
    const bg = this.composite.uniforms.uBg.value;
    if (typeof hexOrVec === 'string') hexToVec3(hexOrVec, bg); else bg.copy(hexOrVec);
  }

  /** Teinte multiplicative de l'éclairage (Vector3 ~1), appliquée selon tintAmount par catégorie. */
  setTint(v) { this.paletteUniforms.uTint.value.copy(v); }

  /** Couleur de la brume (Vector3), vers laquelle tend le lointain. */
  setHaze(v) { this.paletteUniforms.uHaze.value.copy(v); }

  setGlow(g) { this.composite.uniforms.uGlow.value = g; }

  /** Force du fond doux (0 = aucun : formes posées sur le ciel), réglée à chaque image (plus faible la nuit). */
  setPaint(strength, strokeLit = 0) {
    this.paint.uniforms.uPaintStrength.value = strength;
    // corps opaque : même baisse la nuit que le fond doux (rapport à la force de départ)
    this.paint.uniforms.uBody.value = (this.o.body ?? 0) * (this.o.paintStrength > 0 ? strength / this.o.paintStrength : 1);
    this.composite.uniforms.uStrokeLit.value = strokeLit;
  }

  /**
   * Stabilisation dans le temps (diagnostic) : { denoise, hyst, hystAbs, hystK (nombre ou tableau), famKeep,
   * flowerKeep, varKeep, lineHystK, contourHyst }. Sans argument : valeurs de départ.
   */
  setStab(v = null) {
    const u = this.state.uniforms, O = this.o;
    const d = v || {};
    u.uDenoise.value = d.denoise ?? O.denoise;
    u.uHyst.value = d.hyst ?? O.hysteresis;
    u.uHystAbs.value = d.hystAbs ?? O.hystAbs;
    const k = d.hystK ?? O.hystK;
    u.uHystK.value = Array.isArray(k) ? k.slice() : new Array(CATS).fill(k);
    u.uFamKeep.value = d.famKeep ?? O.famKeep;
    u.uFlowerKeep.value = d.flowerKeep ?? O.flowerKeep;
    u.uVarKeep.value = d.varKeep ?? O.varKeep;
    u.uLineHystK.value = d.lineHystK ?? O.lineHystK;
    u.uContourHyst.value = d.contourHyst ?? O.contourHyst;
    u.uLinkTol.value = d.linkTol ?? O.linkTol;
    u.uShapeKeep.value = d.shapeKeep ?? O.shapeKeep;
    u.uBehind.value = d.behind ?? 1;
    u.uBehindCov.value = d.behindCov ?? 0;
    // z-buffer de la couronne et du bois (0 = coupé, comparaison avec l'avant)
    u.uOccCov.value = this.glowSrc.uniforms.uOccCov.value = d.occlusion ?? O.occlusion ?? 0.5;
  }

  /**
   * Ciel fourni par la scène : GLSL qui définit vec4 skyColor(vec3 dir) (rgb couleur, a éblouissement 0–1)
   * et ses uniforms (objets partagés : la scène les met à jour, la passe les lit à chaque image).
   */
  setSky(glsl, uniforms) {
    this.sky?.material.dispose();
    this.sky = new Pass(skyFrag(glsl), { ...uniforms, ...this.viewUniforms, uSkySize: { value: new THREE.Vector2(1, 1) } });
  }

  /**
   * Arrière-plan : les objets du calque `layer` (la scène les y met, avec un matériau qui écrit couleur
   * prémultipliée et opacité) sont rendus seuls, sans grille (MSAA, filtrage linéaire), et posés sur le ciel
   * derrière les glyphes. Leur couverture cache aussi la lumière du soleil et les rayons.
   * strength 0 : couverture gardée pour ce masque, mais aucune couleur (glyphes posés sur le ciel).
   */
  setBackdrop(layer, strength = 1) {
    this.backdropLayer = layer;
    this.composite.uniforms.uBackdrop.value = strength;
  }

  /** Teinte des ombres (cases sombres) ; la teinte des lumières est setTint. */
  setTintShadow(v) { this.paletteUniforms.uTintShadow.value.copy(v); }

  /** Voile de brume à l'horizon : couleur × force, élévation du centre et demi-épaisseur (rad), part de la couleur du ciel. */
  setVeil(color, elev, width, skyShare) {
    const c = this.composite.uniforms;
    c.uVeilColor.value.copy(color);
    c.uVeil.value.set(elev, width);
    c.uHazeSky.value = skyShare;
  }

  /** Rayons crépusculaires : direction du soleil (monde) et couleur × force (zéro : passe sautée). */
  setRays(sunDir, color) {
    this.sunDir.copy(sunDir);
    this.composite.uniforms.uRayDir.value.copy(sunDir).normalize();
    this.rayColor.copy(color);
  }

  /** Lumière du soleil sur les glyphes : éblouissement, liseré de contre-jour, pétales qui s'allument. */
  /** La caméra regarde-t-elle vers la lumière (0–1) : contre-jour du corps de la couronne. */
  setBacklit(v) { this.composite.uniforms.uBacklitCam.value = v; }

  setSunLight(glare, backlight, petalSpark, petalGlow) {
    const c = this.composite.uniforms;
    c.uGlare.value.copy(glare);
    c.uBacklight.value.copy(backlight);
    c.uPetalSpark.value = petalSpark;
    this.glowSrc.uniforms.uPetalGlowBoost.value = petalGlow;
  }

  /** Lueur basse à l'horizon : couleur (déjà multipliée par sa force) et direction de l'astre. */
  setHorizon(color, dir) {
    this.composite.uniforms.uHzColor.value.copy(color);
    this.composite.uniforms.uHzDir.value.copy(dir);
  }

  setSupersample(ss) {
    ss = Math.max(1, Math.min(4, Math.round(ss)));
    if (ss === this.o.supersample) return;
    this.o.supersample = ss;
    this._allocTargets();
  }

  _buildAtlas(dpr) {
    const { ramps, orientedGlyphs, groundGlyphs, familyGlyphs = [], contourGlyphs } = this.o;
    // 1. tous les caractères employés, puis l'atlas (qui mesure leur encre)
    const chars = [' '];
    const idx = (c) => { let i = chars.indexOf(c); if (i < 0) { chars.push(c); i = chars.length - 1; } return i; };
    const rampsUsed = Array.from({ length: CATS }, (_, cat) => (ramps[cat] || ramps[ramps.length - 1]).slice(0, MAX_LEVELS));
    rampsUsed.forEach((r) => r.forEach((lvl) => lvl.forEach(idx)));
    [...orientedGlyphs.slice(0, 6), ...groundGlyphs.slice(0, 4)].forEach(idx);
    familyGlyphs.forEach((set) => set && set.forEach((c) => c && idx(c)));
    (this.o.shapeCandidates || []).forEach((set) => set && set.forEach(idx));
    if (contourGlyphs) contourGlyphs.forEach(idx);
    if (this.atlas) this.atlas.texture.dispose();
    this.atlas = buildGlyphAtlas(chars, { fontSize: this.o.fontSize, fontFamily: this.o.fontFamily, fontWeight: this.o.fontWeight, lineHeight: this.o.lineHeight, dpr,
      cellWidth: this.o.cellWidth, shapes: this.o.shapes });
    const ink = this.atlas.ink;

    // 2. rampes rangées par encre croissante ; position d'encre de chaque palier (0–1)
    const data = this.rampTex.image.data;
    data.fill(0);
    const levelsU = this.state.uniforms.uLevels.value;
    const { inkGamma, inkMix } = this.o;
    this.sortedRamps = [];
    for (let cat = 0; cat < CATS; cat++) {
      const r = rampsUsed[cat];
      const blank = r[0] && r[0].every((c) => c === ' ') ? [r[0]] : [[' ']];
      const rest = (blank[0] === r[0] ? r.slice(1) : r).filter((lvl) => lvl.length);
      const inkOf = (lvl) => lvl.reduce((s, c) => s + ink[idx(c)], 0) / lvl.length;
      rest.sort((a, b) => inkOf(a) - inkOf(b));
      const sorted = [...blank, ...rest].slice(0, MAX_LEVELS);
      const L = sorted.length;
      const maxInk = Math.max(1e-6, ...sorted.map(inkOf));
      sorted.forEach((lvl, l) => {
        const variants = lvl.slice(0, MAX_VARIANTS);
        const row = cat * MAX_LEVELS + l;
        variants.forEach((c, k) => { data[(row * MAX_VARIANTS + k) * 4] = idx(c); });
        data[row * MAX_VARIANTS * 4 + 1] = variants.length;
        // position du palier : mélange d'un pas régulier et de l'encre réelle (perçue ~ racine de l'encre)
        const lin = L > 1 ? l / (L - 1) : 0;
        const byInk = Math.pow(inkOf(lvl) / maxInk, inkGamma);
        data[row * MAX_VARIANTS * 4 + 2] = l === 0 ? 0 : inkMix * byInk + (1 - inkMix) * lin;
        data[row * MAX_VARIANTS * 4 + 3] = l === 0 ? 0 : inkOf(lvl); // encre réelle (part de la case)
      });
      levelsU[cat] = Math.max(2, L);
      this.sortedRamps.push(sorted.map((lvl) => lvl.join('')));
    }
    this.rampTex.needsUpdate = true;

    // 3. glyphes spéciaux
    const g = this.glyphUniforms;
    [...orientedGlyphs.slice(0, 6), ...groundGlyphs.slice(0, 4)].forEach((c, i) => { g.uOrientedGlyph.value[i] = idx(c); });
    const fam = this.state.uniforms.uFamGlyph.value;
    fam.fill(-1);
    familyGlyphs.forEach((set, cat) => set && set.slice(0, 4).forEach((c, i) => { fam[cat * 4 + i] = c ? idx(c) : -1; }));
    const ct = this.state.uniforms.uContour.value;
    ct.fill(-1);
    if (contourGlyphs) contourGlyphs.slice(0, CONTOUR_GLYPHS).forEach((c, i) => { ct[i] = idx(c); });
    g.uFamGlyphP.value = fam.slice();
    g.uContourP.value = ct.slice();

    // 4. choix par la forme : vecteur de forme de chaque glyphe, candidats par famille
    //    (une seule texture : la passe d'état est déjà à 15 textures sur 16)
    const tw = Math.max(16, chars.length);
    const td = new Float32Array(tw * (CATS + 1) * 4);
    this.atlas.shape.forEach((z, i) => td.set(z, i * 4));
    (this.o.shapeCandidates || []).forEach((set, cat) => {
      if (!set || cat >= CATS) return;
      const list = set.slice(0, 16), row = (cat + 1) * tw;
      list.forEach((c, k) => { td[(row + k) * 4] = idx(c); });
      td[row * 4 + 1] = list.length;
    });
    this.shapeTab?.dispose();
    this.shapeTab = new THREE.DataTexture(td, tw, CATS + 1, THREE.RGBAFormat, THREE.FloatType);
    this.shapeTab.minFilter = this.shapeTab.magFilter = THREE.NearestFilter;
    this.shapeTab.needsUpdate = true;
    this.state.uniforms.tShapeTab.value = this.shapeTab;

    this.atlas.chars = chars;
    this.composite.uniforms.tAtlas.value = this.atlas.texture;
    this.composite.uniforms.uCellPx.value = [this.atlas.cellW, this.atlas.cellH];
    this.composite.uniforms.uStrokePx.value = Math.max(1, this.o.shapes.stroke * this.atlas.cellW);
    this.composite.uniforms.uWarmGlyph.value = chars.indexOf('✧');
    this.dpr = dpr;
  }

  /**
   * Adapte la grille à la taille du canvas. Renvoie { cols, rows, aspect } :
   * l'aspect est celui de la zone de caractères, à donner à la caméra.
   */
  setSize(widthCss, heightCss, dpr) {
    if (dpr !== this.dpr || !this.atlas) this._buildAtlas(dpr);
    const W = Math.floor(widthCss * dpr), H = Math.floor(heightCss * dpr);
    const { cellW, cellH } = this.atlas;
    this.cols = Math.max(1, Math.floor(W / cellW));
    this.rows = Math.max(1, Math.floor(H / cellH));
    this.composite.uniforms.uOffsetPx.value = [Math.floor((W - this.cols * cellW) / 2), Math.floor((H - this.rows * cellH) / 2)];
    this.gridI.value = [this.cols, this.rows];
    // halo : même rayon en pixels quelle que soit la finesse
    this.glowH.uniforms.uStep.value = (GLOW_REF_CELL[0] * dpr) / cellW;
    this.glowV.uniforms.uStep.value = (GLOW_REF_CELL[1] * dpr) / cellH;
    this._allocTargets();
    return { cols: this.cols, rows: this.rows, aspect: (this.cols * cellW) / (this.rows * cellH) };
  }

  /** Hauteur, en sous-échantillons, de la cible de rendu de la scène (pour l'épaisseur minimale projetée). */
  get sceneHeight() { return this.rows * this.o.supersample; }

  /** Taille d'une case en px CSS. */
  get cellCss() { return { w: this.atlas.cellW / this.dpr, h: this.atlas.cellH / this.dpr }; }

  _targets() { return [this.sceneRT, this.cellRT, this.stateA, this.stateB, this.glowS, this.glowA, this.glowB, this.probeRT, this.skyRT, this.raysRT, this.backdropRT, this.paintRT, this.strokeRT, this.fineRT]; }

  _allocTargets() {
    const ss = this.o.supersample;
    const { cols, rows } = this;
    for (const t of this._targets()) t?.dispose();
    this.sceneRT = makeTarget(cols * ss, rows * ss, { count: 6, depth: true });
    this.cellRT = makeTarget(cols, rows, { count: 7 });
    this.stateA = makeTarget(cols, rows, { count: 4 });
    this.stateB = makeTarget(cols, rows, { count: 4 });
    this.glowS = makeTarget(cols, rows, { count: 2, filter: THREE.LinearFilter }); // halo + « air »
    this.glowA = makeTarget(cols, rows, { filter: THREE.LinearFilter });
    this.glowB = makeTarget(cols, rows, { filter: THREE.LinearFilter });
    this.probeRT = makeTarget(cols, rows, { type: THREE.UnsignedByteType });
    this.skyRT = makeTarget(cols * 2, rows * 2, { count: 2, filter: THREE.LinearFilter }); // ciel, lumière du soleil
    // arrière-plan : 8 bits suffisent (fond sombre), MSAA 4 pour des bords doux sans grille
    this.backdropRT = makeTarget(cols * 2, rows * 2, { type: THREE.UnsignedByteType, filter: THREE.LinearFilter, depth: true, samples: 4 });
    this.raysRT = makeTarget(cols, rows, { filter: THREE.LinearFilter });
    // fond doux : 8 bits, filtrage linéaire, à la résolution des sous-échantillons
    this.paintRT = makeTarget(cols * ss, rows * ss, { type: THREE.UnsignedByteType, filter: THREE.LinearFilter });
    this.strokeRT = makeTarget(cols, rows, { type: THREE.UnsignedByteType }); // traits longs : résumé par case
    this.fineRT = makeTarget(cols, rows * Math.max(1, this.o.shapes.fineRows ?? 0)); // trame fine : un texel par rond
    this.down.uniforms.uSS.value = ss;
    this.down.uniforms.uSrcSize.value = [cols * ss, rows * ss];
    const du = this.depthUniforms;
    du.tDepth.value = this.sceneRT.depthTexture;
    du.tSCat.value = this.sceneRT.textures[1]; du.tSCat2.value = this.sceneRT.textures[3]; du.tSCat3.value = this.sceneRT.textures[5];
    du.uSS.value = ss;
    this.reset = true;
    this.warmUp();
  }

  /**
   * Préchauffage : rend une fois les passes qui ne tournent que dans certains moments (rayons du couchant),
   * pour que leur programme soit compilé au démarrage et pas à leur première image (à-coup mesuré : 23 à 61 ms
   * à la première image du couchant, tools/sunset-spike.mjs). Le résultat est jeté : la passe le refait au besoin.
   */
  warmUp() {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    this.rays.uniforms.tAir.value = this.glowS.textures[1];
    this.rays.render(r, this.raysRT);
    r.setRenderTarget(prev);
  }

  render(scene, camera) {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();

    // 1. scène dans les 5 cibles
    r.setRenderTarget(this.sceneRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    const autoClear = r.autoClear;
    r.autoClear = false;
    r.render(scene, camera);
    r.autoClear = autoClear;
    this.depthUniforms.uNear.value = camera.near;
    this.depthUniforms.uFar.value = camera.far;

    // 2. moyenne par case
    const d = this.down.uniforms;
    const st = this.sceneRT.textures;
    d.tData.value = st[0]; d.tCat.value = st[1]; d.tOriented.value = st[2]; d.tCat2.value = st[3]; d.tExtra.value = st[4]; d.tCat3.value = st[5];
    this.down.render(r, this.cellRT);

    // 2 bis. fond doux (à la résolution des sous-échantillons)
    const pu = this.paint.uniforms;
    pu.tData.value = st[0]; pu.tCat.value = st[1]; pu.tOriented.value = st[2]; pu.tCat2.value = st[3]; pu.tExtra.value = st[4]; pu.tCat3.value = st[5];
    this.paint.render(r, this.paintRT);

    // 3. catégories, paliers, traits, variantes + hystérésis
    const s = this.state.uniforms;
    const ct = this.cellRT.textures;
    s.tData.value = ct[0]; s.tCat.value = ct[1]; s.tOriented.value = ct[2]; s.tCat2.value = ct[3]; s.tExtra.value = ct[4]; s.tMoment.value = ct[5]; s.tCat3.value = ct[6];
    s.tPrev.value = this.stateA.textures[0];
    s.tPrev2.value = this.stateA.textures[2];
    s.tPrev3.value = this.stateA.textures[3];
    s.uReset.value = this.reset ? 1 : 0;
    s.uCamWorld.value.copy(camera.matrixWorld);
    s.uProjK.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    this.state.render(r, this.stateB);
    s.uPrevView.value.copy(camera.matrixWorldInverse);
    s.uPrevProj.value.copy(camera.projectionMatrix);
    [this.stateA, this.stateB] = [this.stateB, this.stateA];
    this.reset = false;

    // 4. halo
    this.glowSrc.uniforms.tState.value = this.stateA.textures[0];
    this.glowSrc.uniforms.tAux.value = this.stateA.textures[1];
    this.glowSrc.uniforms.tState2.value = this.stateA.textures[2];
    this.glowSrc.uniforms.tCellCat.value = this.cellRT.textures[1];
    this.glowSrc.render(r, this.glowS);
    this.glowH.uniforms.tSrc.value = this.glowS.textures[0];
    this.glowH.render(r, this.glowA);
    this.glowV.uniforms.tSrc.value = this.glowA.texture;
    this.glowV.render(r, this.glowB);

    // 5. ciel (fonction de la scène), à 2× la résolution des cases
    const c = this.composite.uniforms;
    c.uInvVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    c.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    this.sky.uniforms.uSkySize.value.set(this.cols * 2, this.rows * 2);
    if (!this.skipSky) this.sky.render(r, this.skyRT);
    c.tSky.value = this.skyRT.textures[0];
    c.tSkyLight.value = this.skyRT.textures[1];

    // 5 bis. arrière-plan (reliefs) : seuls les objets de son calque, avec leur propre profondeur
    r.setRenderTarget(this.backdropRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    if (this.backdropLayer != null) {
      const mask = camera.layers.mask;
      camera.layers.set(this.backdropLayer);
      const ac = r.autoClear;
      r.autoClear = false;
      r.render(scene, camera);
      r.autoClear = ac;
      camera.layers.mask = mask;
    }
    c.tBackdrop.value = this.backdropRT.texture;

    // 6. rayons crépusculaires : seulement quand la scène en demande et que le soleil est devant la caméra
    c.uRayColor.value.set(0, 0, 0);
    if (this.rayColor.lengthSq() > 1e-8) {
      _v4.set(this.sunDir.x, this.sunDir.y, this.sunDir.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      if (_v4.w > 1e-4) {
        c.uSunUV.value.set((_v4.x / _v4.w) * 0.5 + 0.5, (_v4.y / _v4.w) * 0.5 + 0.5);
        this.rays.uniforms.tAir.value = this.glowS.textures[1];
        this.rays.uniforms.uAspect.value = camera.aspect;
        this.rays.render(r, this.raysRT);
        this.raysRuns = (this.raysRuns || 0) + 1; // tests : la passe a-t-elle déjà tourné ?
        c.uRayColor.value.copy(this.rayColor);
      }
    }
    c.tRays.value = this.raysRT.texture;

    // 7. glyphes à l'écran
    c.tState.value = this.stateA.textures[0];
    c.tAux.value = this.stateA.textures[1];
    c.tState2.value = this.stateA.textures[2];
    c.tGlow.value = this.glowB.texture;
    c.tPaint.value = this.paintRT.texture;
    c.tAirC.value = this.glowS.textures[1];
    if (this.o.shapes.longStroke > 1.001) {
      const su = this.stroke.uniforms;
      su.tState.value = this.stateA.textures[0]; su.tState2.value = this.stateA.textures[2]; su.tCellExtra.value = this.cellRT.textures[4];
      this.stroke.render(r, this.strokeRT);
    }
    c.tStroke.value = this.strokeRT.texture;
    c.tCellCat.value = this.cellRT.textures[1]; c.tMoment.value = this.cellRT.textures[5]; c.tCellExtra.value = this.cellRT.textures[4];
    if ((this.o.shapes.fineRows ?? 0) > 0) {
      const fu = this.fine.uniforms;
      fu.tScene.value = this.sceneRT.textures[0]; fu.tSceneCat.value = this.sceneRT.textures[1];
      fu.uSSf.value = this.o.supersample; fu.uFineExpo.value = this.state.uniforms.uExposure.value * this.state.uniforms.uExpo.value[0];
      this.fine.render(r, this.fineRT);
    }
    c.tFine.value = this.fineRT.texture;
    this.composite.render(r, null);

    r.setRenderTarget(prevTarget);
    r.setClearColor(prevClear, prevAlpha);
  }

  /**
   * Lecture de la grille affichée (tests) :
   * { cols, rows, glyph: Uint8Array (indice+1, 0 = vide), cat, oriented: Uint8Array (glyphe de pétale+1, 0 = aucun), chars }
   */
  readCells(withColor = false) {
    const buf = this._probeRead(0);
    const n = this.cols * this.rows;
    const glyph = new Uint8Array(n), cat = new Uint8Array(n), oriented = new Uint8Array(n);
    for (let i = 0; i < n; i++) { glyph[i] = buf[i * 4]; cat[i] = buf[i * 4 + 1]; oriented[i] = buf[i * 4 + 2]; }
    // couleur réelle du glyphe de chaque case (RVB 0–255, avant halo), si demandée
    const color = withColor ? this._probeRead(1) : null;
    return { cols: this.cols, rows: this.rows, glyph, cat, oriented, color, chars: this.atlas.chars };
  }

  _probeRead(mode) {
    const u = this.probe.uniforms;
    u.tState.value = this.stateA.textures[0];
    u.tAux.value = this.stateA.textures[1];
    u.tState2.value = this.stateA.textures[2];
    u.tState3.value = this.stateA.textures[3];
    const ct = this.cellRT.textures;
    u.tCellCat.value = ct[1]; u.tCellCat2.value = ct[3]; u.tCellCat3.value = ct[6];
    u.uMode.value = mode;
    this.probe.render(this.renderer, this.probeRT);
    const buf = new Uint8Array(this.cols * this.rows * 4);
    this.renderer.readRenderTargetPixels(this.probeRT, 0, 0, this.cols, this.rows, buf);
    this.renderer.setRenderTarget(null);
    return buf;
  }

  /** Tests : profondeur linéaire (m) de la famille affichée de chaque case, -1 pour le ciel. */
  readDepthCells() {
    const b = this._probeRead(2);
    const n = this.cols * this.rows, out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const cm = b[i * 4] + b[i * 4 + 1] * 256 + b[i * 4 + 2] * 65536;
      out[i] = cm ? cm / 100 : -1;
    }
    return out;
  }

  /** Tests : intensité (0–1, après débruitage) de chaque case, et position d'encre des paliers par famille. */
  readIntensityCells() {
    const b = this._probeRead(4);
    const n = this.cols * this.rows, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = (b[i * 4] + b[i * 4 + 1] * 256) / 65535;
    return out;
  }

  rampLevels() {
    const d = this.rampTex.image.data, L = this.state.uniforms.uLevels.value;
    return Array.from({ length: CATS }, (_, cat) => Array.from({ length: L[cat] }, (_, l) => d[(cat * MAX_LEVELS + l) * MAX_VARIANTS * 4 + 2]));
  }

  /** Tests (session 7) : couverture brute (0–1) des fleurs et du bois par case, et le seuil du z-buffer. */
  readFrontCells() {
    const b = this._probeRead(5);
    const n = this.cols * this.rows, flower = new Float32Array(n), wood = new Float32Array(n);
    for (let i = 0; i < n; i++) { flower[i] = b[i * 4] / 255; wood[i] = b[i * 4 + 1] / 255; }
    return { flower, wood, threshold: this.state.uniforms.uOccCov.value };
  }

  /** Tests : couverture brute (0–1, avant tout maintien) des fleurs et de la famille affichée, et source de la mémoire, par case. */
  readCoverCells() {
    const b = this._probeRead(3);
    const n = this.cols * this.rows, flower = new Float32Array(n), own = new Float32Array(n);
    const linked = new Uint8Array(n), source = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      flower[i] = b[i * 4] / 255; own[i] = b[i * 4 + 1] / 255;
      const lx = b[i * 4 + 2], ly = b[i * 4 + 3];
      linked[i] = lx ? 1 : 0;
      // case source (indice dans l'image précédente) de la mémoire de cette case, -1 = décision neuve
      source[i] = lx ? i + (lx - 9) + (ly - 9) * this.cols : -1;
    }
    return { flower, own, linked, source };
  }

  dispose() {
    for (const t of this._targets()) t?.dispose();
    this.atlas?.texture.dispose();
    this.rampTex.dispose();
  }
}
