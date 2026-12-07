// Traduction d'une scène three.js en caractères, entièrement sur GPU.
// Module indépendant : il ne connaît que le contrat de asciiMaterial.js.
//
//   scène ──(MRT, sous-échantillonnée SS×SS par case)──► moyenne par case
//        ──► catégorie + palier de sa rampe + hystérésis (ping-pong) ──► halo (flou H+V) ──► glyphes à l'écran
import * as THREE from 'three';
import { buildGlyphAtlas } from './glyphAtlas.js';
import {
  FULLSCREEN_VERT, DOWNSAMPLE_FRAG, STATE_FRAG, GLOW_H_FRAG, GLOW_V_FRAG, COMPOSITE_FRAG, PROBE_FRAG,
  CATS, MAX_LEVELS, MAX_VARIANTS, ORIENTED_GLYPHS,
} from './shaders.js';

export { ASCII_OUTPUT_GLSL, asciiShaderMaterial } from './asciiMaterial.js';
export { CATS };

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const ORTHO = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

class Pass {
  constructor(fragmentShader, uniforms) {
    this.uniforms = uniforms;
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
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

function makeTarget(w, h, { count = 1, type = THREE.HalfFloatType, filter = THREE.NearestFilter, depth = false } = {}) {
  return new THREE.WebGLRenderTarget(w, h, {
    count,
    type,
    format: THREE.RGBAFormat,
    minFilter: filter,
    magFilter: filter,
    depthBuffer: depth,
    stencilBuffer: false,
    generateMipmaps: false,
  });
}

const fill = (arr, n, def) => Array.from({ length: n }, (_, i) => (arr && arr[i] !== undefined ? arr[i] : def));

export class AsciiRenderer {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {object} o
   *   fontSize, fontFamily, lineHeight
   *   ramps           : une rampe par catégorie (tableau de paliers, chacun tableau de caractères ; palier 0 = vide)
   *   orientedGlyphs  : 6 glyphes [horizontal, \\, |, /, biais, face] ; groundGlyphs : 4 glyphes plats (posés)
   *   palette         : { background, categories: [[a, b] …] } en '#rrggbb'
   *   par catégorie   : priority, tintAmount, gain, dim, glowWeight, exposure, occluders
   *   supersample, hysteresis, glow, exposure, gamma, orientedMinI, flashGlow, flashGain
   */
  constructor(renderer, o) {
    this.renderer = renderer;
    this.o = {
      supersample: 3, hysteresis: 0.2, glow: 0.35, exposure: 1, gamma: 1,
      orientedCategory: 0, orientedDominance: 0.55, orientedMinCov: 0.06, orientedCrowd: 1.6, orientedMinI: 0.2,
      flashGlow: 1.4, flashGain: 0.6,
      ...o,
    };
    const O = this.o;
    O.priority = fill(O.priority, CATS, 1);
    O.tintAmount = fill(O.tintAmount, CATS, 0.25);
    O.gain = fill(O.gain, CATS, 1);
    O.dim = fill(O.dim, CATS, 0.55);
    O.glowWeight = fill(O.glowWeight, CATS, 1);
    O.catExposure = fill(O.catExposure, CATS, 1);
    O.occluders = fill(O.occluders, CATS, 1);
    this.cols = 1; this.rows = 1; this.dpr = 0;
    this.atlas = null;
    this.reset = true;

    const palette = {
      uCatA: { value: Array.from({ length: CATS }, () => new THREE.Vector3()) },
      uCatB: { value: Array.from({ length: CATS }, () => new THREE.Vector3()) },
      uGain: { value: O.gain.slice() },
      uDim: { value: O.dim.slice() },
      uTintAmt: { value: O.tintAmount.slice() },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    };
    this.paletteUniforms = palette;
    this.rampTex = new THREE.DataTexture(new Float32Array(MAX_VARIANTS * CATS * MAX_LEVELS * 4), MAX_VARIANTS, CATS * MAX_LEVELS, THREE.RGBAFormat, THREE.FloatType);
    this.rampTex.minFilter = this.rampTex.magFilter = THREE.NearestFilter;
    const glyphU = {
      tRamp: { value: this.rampTex },
      uOrientedGlyph: { value: new Array(ORIENTED_GLYPHS).fill(0) },
    };
    this.glyphUniforms = glyphU;
    const gridI = { value: [1, 1] };
    this.gridI = gridI;
    const levels = { value: new Array(CATS).fill(2) };
    const v4 = (a, i) => new THREE.Vector4(a[i], a[i + 1], a[i + 2], a[i + 3]);

    this.down = new Pass(DOWNSAMPLE_FRAG, {
      tData: { value: null }, tCat: { value: null }, tOriented: { value: null }, tCat2: { value: null },
      uSS: { value: 3 }, uSrcSize: { value: [1, 1] },
    });
    this.state = new Pass(STATE_FRAG, {
      tData: { value: null }, tCat: { value: null }, tCat2: { value: null }, tOriented: { value: null }, tPrev: { value: null },
      uGrid: gridI, uLevels: levels, uExpo: { value: O.catExposure.slice() }, uHyst: { value: O.hysteresis },
      uExposure: { value: O.exposure }, uGamma: { value: O.gamma }, uReset: { value: 1 },
      uPrioA: { value: v4(O.priority, 0) }, uPrioB: { value: v4(O.priority, 4) },
      uOrientedCategory: { value: O.orientedCategory },
      uOrientedDominance: { value: O.orientedDominance },
      uOrientedMinCov: { value: O.orientedMinCov },
      uOrientedMinI: { value: O.orientedMinI },
      uOrientedCrowd: { value: O.orientedCrowd },
      uOccA: { value: v4(O.occluders, 0) }, uOccB: { value: v4(O.occluders, 4) },
    });
    this.glowH = new Pass(GLOW_H_FRAG, {
      tState: { value: null }, tAux: { value: null }, uGrid: gridI, uLevels: levels,
      uGlowW: { value: O.glowWeight.slice() }, uFlashGlow: { value: O.flashGlow }, ...palette,
    });
    this.glowV = new Pass(GLOW_V_FRAG, { tSrc: { value: null }, uGrid: gridI });
    this.composite = new Pass(COMPOSITE_FRAG, {
      tState: { value: null }, tAux: { value: null }, tGlow: { value: null }, tAtlas: { value: null },
      uCellPx: { value: [1, 1] }, uOffsetPx: { value: [0, 0] }, uGrid: gridI,
      uBg: { value: new THREE.Vector3() }, uGlow: { value: O.glow }, uFlashGain: { value: O.flashGain },
      uInvVP: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uHzColor: { value: new THREE.Vector3() }, uHzDir: { value: new THREE.Vector3(1, 0, 0) },
      ...palette, ...glyphU,
    });
    this.probe = new Pass(PROBE_FRAG, { tState: { value: null }, tAux: { value: null }, uMode: { value: 0 }, ...glyphU, ...palette });

    this.setPalette(O.palette);
  }

  /** Change la palette : { background, categories: [[a, b], …] }. */
  setPalette(p) {
    this.o.palette = p;
    p.categories.forEach(([a, b], i) => {
      hexToVec3(a, this.paletteUniforms.uCatA.value[i]);
      hexToVec3(b, this.paletteUniforms.uCatB.value[i]);
    });
    this.setBackground(p.background);
  }

  setBackground(hexOrVec) {
    const bg = this.composite.uniforms.uBg.value;
    if (typeof hexOrVec === 'string') hexToVec3(hexOrVec, bg); else bg.copy(hexOrVec);
  }

  /** Teinte multiplicative de l'éclairage (Vector3 ~1), appliquée selon tintAmount par catégorie. */
  setTint(v) { this.paletteUniforms.uTint.value.copy(v); }

  setGlow(g) { this.composite.uniforms.uGlow.value = g; }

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
    const { ramps, orientedGlyphs, groundGlyphs } = this.o;
    const chars = [' '];
    const idx = (c) => { let i = chars.indexOf(c); if (i < 0) { chars.push(c); i = chars.length - 1; } return i; };
    const data = this.rampTex.image.data;
    data.fill(0);
    const levelsU = this.state.uniforms.uLevels.value;
    for (let cat = 0; cat < CATS; cat++) {
      // un pétale se reconnaît à sa couleur (toujours rose) : les autres familles peuvent
      // partager ses glyphes (l'herbe utilise | par exemple)
      const allowed = (ramps[cat] || ramps[ramps.length - 1]).slice(0, MAX_LEVELS);
      let last = [' '];
      allowed.forEach((lvl, l) => {
        const variants = (lvl.length ? lvl : last).slice(0, MAX_VARIANTS);
        if (lvl.length) last = lvl;
        const row = cat * MAX_LEVELS + l;
        variants.forEach((c, k) => { data[(row * MAX_VARIANTS + k) * 4] = idx(c); });
        data[row * MAX_VARIANTS * 4 + 1] = variants.length;
      });
      levelsU[cat] = Math.max(2, allowed.length);
    }
    this.rampTex.needsUpdate = true;
    const g = this.glyphUniforms;
    [...orientedGlyphs.slice(0, 6), ...groundGlyphs.slice(0, 4)].forEach((c, i) => { g.uOrientedGlyph.value[i] = idx(c); });
    if (this.atlas) this.atlas.texture.dispose();
    this.atlas = buildGlyphAtlas(chars, { fontSize: this.o.fontSize, fontFamily: this.o.fontFamily, lineHeight: this.o.lineHeight, dpr });
    this.atlas.chars = chars;
    this.composite.uniforms.tAtlas.value = this.atlas.texture;
    this.composite.uniforms.uCellPx.value = [this.atlas.cellW, this.atlas.cellH];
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
    this._allocTargets();
    return { cols: this.cols, rows: this.rows, aspect: (this.cols * cellW) / (this.rows * cellH) };
  }

  /** Hauteur, en sous-échantillons, de la cible de rendu de la scène (pour l'épaisseur minimale projetée). */
  get sceneHeight() { return this.rows * this.o.supersample; }

  _allocTargets() {
    const ss = this.o.supersample;
    const { cols, rows } = this;
    for (const t of [this.sceneRT, this.cellRT, this.stateA, this.stateB, this.glowA, this.glowB, this.probeRT]) t?.dispose();
    this.sceneRT = makeTarget(cols * ss, rows * ss, { count: 4, depth: true });
    this.cellRT = makeTarget(cols, rows, { count: 4 });
    this.stateA = makeTarget(cols, rows, { count: 2 });
    this.stateB = makeTarget(cols, rows, { count: 2 });
    this.glowA = makeTarget(cols, rows);
    this.glowB = makeTarget(cols, rows, { filter: THREE.LinearFilter });
    this.probeRT = makeTarget(cols, rows, { type: THREE.UnsignedByteType });
    this.down.uniforms.uSS.value = ss;
    this.down.uniforms.uSrcSize.value = [cols * ss, rows * ss];
    this.reset = true;
  }

  render(scene, camera) {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();

    // 1. scène dans les 4 cibles
    r.setRenderTarget(this.sceneRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    const autoClear = r.autoClear;
    r.autoClear = false;
    r.render(scene, camera);
    r.autoClear = autoClear;

    // 2. moyenne par case
    const d = this.down.uniforms;
    d.tData.value = this.sceneRT.textures[0];
    d.tCat.value = this.sceneRT.textures[1];
    d.tOriented.value = this.sceneRT.textures[2];
    d.tCat2.value = this.sceneRT.textures[3];
    this.down.render(r, this.cellRT);

    // 3. catégories, paliers + hystérésis
    const s = this.state.uniforms;
    s.tData.value = this.cellRT.textures[0];
    s.tCat.value = this.cellRT.textures[1];
    s.tOriented.value = this.cellRT.textures[2];
    s.tCat2.value = this.cellRT.textures[3];
    s.tPrev.value = this.stateA.textures[0];
    s.uReset.value = this.reset ? 1 : 0;
    this.state.render(r, this.stateB);
    [this.stateA, this.stateB] = [this.stateB, this.stateA];
    this.reset = false;

    // 4. halo
    this.glowH.uniforms.tState.value = this.stateA.textures[0];
    this.glowH.uniforms.tAux.value = this.stateA.textures[1];
    this.glowH.render(r, this.glowA);
    this.glowV.uniforms.tSrc.value = this.glowA.texture;
    this.glowV.render(r, this.glowB);

    // 5. glyphes à l'écran, sur un fond qui connaît la direction de chaque pixel (lueur d'horizon)
    const c = this.composite.uniforms;
    c.uInvVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    c.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    c.tState.value = this.stateA.textures[0];
    c.tAux.value = this.stateA.textures[1];
    c.tGlow.value = this.glowB.texture;
    this.composite.render(r, null);

    r.setRenderTarget(prevTarget);
    r.setClearColor(prevClear, prevAlpha);
  }

  /**
   * Lecture de la grille affichée (tests) :
   * { cols, rows, glyph: Uint8Array (indice+1, 0 = vide), cat, oriented: Uint8Array (glyphe orienté+1, 0 = aucun), chars }
   */
  readCells(withColor = false) {
    const read = (mode) => {
      const u = this.probe.uniforms;
      u.tState.value = this.stateA.textures[0];
      u.tAux.value = this.stateA.textures[1];
      u.uMode.value = mode;
      this.probe.render(this.renderer, this.probeRT);
      const buf = new Uint8Array(this.cols * this.rows * 4);
      this.renderer.readRenderTargetPixels(this.probeRT, 0, 0, this.cols, this.rows, buf);
      this.renderer.setRenderTarget(null);
      return buf;
    };
    const buf = read(0);
    const n = this.cols * this.rows;
    const glyph = new Uint8Array(n), cat = new Uint8Array(n), oriented = new Uint8Array(n);
    for (let i = 0; i < n; i++) { glyph[i] = buf[i * 4]; cat[i] = buf[i * 4 + 1]; oriented[i] = buf[i * 4 + 2]; }
    // couleur réelle du glyphe de chaque case (RVB 0–255, avant halo), si demandée
    const color = withColor ? read(1) : null;
    return { cols: this.cols, rows: this.rows, glyph, cat, oriented, color, chars: this.atlas.chars };
  }

  dispose() {
    for (const t of [this.sceneRT, this.cellRT, this.stateA, this.stateB, this.glowA, this.glowB, this.probeRT]) t?.dispose();
    this.atlas?.texture.dispose();
    this.rampTex.dispose();
  }
}
