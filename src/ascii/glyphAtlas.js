// Atlas de glyphes dessiné une fois au démarrage (et à chaque changement de densité de pixels)
// sur un canvas 2D, avec les polices locales : aucune requête réseau.
// L'encre de chaque glyphe (part de la case couverte) est mesurée sur l'atlas lui-même : les rampes
// sont rangées et les paliers choisis d'après cette encre réelle, quelle que soit la police trouvée.
//
// Formes dessinées (session 6) : quelques caractères réservés ne sont pas pris dans la police mais dessinés
// en vectoriel, anticrénelés, à la taille de la case (ronds, tirets, traits). Ils passent par le même chemin
// que les autres (encre mesurée, rampes, hystérésis, sondes de test). Le rond chaud est dessiné en jaune pur :
// la passe finale lit son canal bleu à zéro et le réchauffe (reflets).
// Vecteur de forme : encre de chaque glyphe dans 4 zones rondes (quarts de case), pour choisir un caractère
// d'après la forme d'un bord (passe d'état).
import * as THREE from 'three';

// caractère → forme : ronds (indice de taille dans shapes.dot), rond chaud, tirets (indice dans shapes.dash),
// traits orientés (angle à l'écran en degrés, 0 = horizontal, 90 = vertical), petit trait vertical
export const SHAPE_CHARS = {
  '·': { kind: 'dot', size: 0 }, '∙': { kind: 'dot', size: 1 }, '•': { kind: 'dot', size: 2 },
  '●': { kind: 'dot', size: 3 }, '⬤': { kind: 'dot', size: 4 }, '✧': { kind: 'dot', size: 4, warm: true },
  '‐': { kind: 'dash', size: 0 }, '–': { kind: 'dash', size: 1 }, '—': { kind: 'dash', size: 2 },
  '─': { kind: 'line', angle: 0 }, '╱': { kind: 'line', angle: 60 }, '│': { kind: 'line', angle: 90 }, '╲': { kind: 'line', angle: 120 },
  '╵': { kind: 'tick' },
};
export const isShapeChar = (c) => Object.prototype.hasOwnProperty.call(SHAPE_CHARS, c);

/** Pas des ronds (px) : largeur de la case, ou hauteur d'une rangée de ronds si elle est plus petite. */
export function dotPitch(cellW, cellH, dotRows) { return Math.min(cellW, cellH / dotRows); }

function drawShape(ctx, s, x0, cellW, cellH, shapes) {
  const rows = s.kind === 'dot' || s.kind === 'dash' ? shapes.dotRows : 1;
  const pitch = dotPitch(cellW, cellH, shapes.dotRows);
  const lw = Math.max(1, shapes.stroke * cellW);
  ctx.fillStyle = ctx.strokeStyle = s.warm ? '#ffff00' : '#fff';
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  for (let k = 0; k < rows; k++) {
    const cx = x0 + cellW / 2, cy = cellH * (k + 0.5) / rows;
    if (s.kind === 'dot') {
      const r = 0.5 * pitch * shapes.dot[s.size];
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.35, r), 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'dash') {
      const h = 0.5 * Math.max(lw, cellW * shapes.dash[s.size]);
      ctx.beginPath(); ctx.moveTo(cx - h + lw / 2, cy); ctx.lineTo(cx + h - lw / 2, cy); ctx.stroke();
    } else if (s.kind === 'tick') {
      const h = 0.22 * cellH;
      ctx.beginPath(); ctx.moveTo(cx, cy - h + lw / 2); ctx.lineTo(cx, cy + h - lw / 2); ctx.stroke();
    } else if (s.kind === 'line') {
      // segment par le centre, le plus long possible dans la case (marge d'un demi-trait)
      const a = (s.angle * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a);
      const hw = cellW / 2 - lw / 2, hh = cellH / 2 - lw / 2;
      const t = Math.min(Math.abs(dx) > 1e-3 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-3 ? hh / Math.abs(dy) : 1e9) * 0.95;
      ctx.beginPath(); ctx.moveTo(cx - dx * t, cy - dy * t); ctx.lineTo(cx + dx * t, cy + dy * t); ctx.stroke();
    }
  }
}

export function buildGlyphAtlas(chars, { fontSize, fontFamily, fontWeight = 'normal', lineHeight, dpr, cellWidth = 0, shapes }) {
  const fontPx = Math.max(4, Math.round(fontSize * dpr));
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d', { willReadFrequently: true });
  const font = `${fontWeight} ${fontPx}px ${fontFamily}`;
  ctx.font = font;
  // largeur de case : celle de la police, ou imposée (cases presque carrées : les caractères restent centrés)
  const cellW = Math.max(2, cellWidth > 0 ? Math.round(cellWidth * dpr) : Math.round(ctx.measureText('M').width));
  const cellH = Math.max(2, Math.round(fontPx * lineHeight));
  canvas.width = cellW * chars.length;
  canvas.height = cellH;
  ctx = canvas.getContext('2d', { willReadFrequently: true });
  // fond noir opaque : le canal rouge porte directement la couverture du glyphe
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chars.forEach((ch, i) => {
    if (ch === ' ') return;
    if (shapes && isShapeChar(ch)) {
      ctx.save();
      ctx.beginPath(); ctx.rect(i * cellW, 0, cellW, cellH); ctx.clip();
      drawShape(ctx, SHAPE_CHARS[ch], i * cellW, cellW, cellH, shapes);
      ctx.restore();
      ctx.fillStyle = '#fff';
    } else {
      ctx.fillText(ch, i * cellW + cellW / 2, cellH / 2 + fontPx * 0.04);
    }
  });
  // encre mesurée (0–1) de chaque glyphe, et son vecteur de forme : encre dans 4 zones rondes
  // (haut-gauche, haut-droite, bas-gauche, bas-droite ; rayon 0,6 du quart de case, un peu de recouvrement)
  const px = ctx.getImageData(0, 0, canvas.width, cellH).data;
  const ink = [], shape = [];
  const zc = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  chars.forEach((_, i) => {
    let s = 0;
    const z = [0, 0, 0, 0], zn = [0, 0, 0, 0];
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        const v = px[(y * canvas.width + i * cellW + x) * 4] / 255;
        s += v;
        const u = (x + 0.5) / cellW, w = (y + 0.5) / cellH;
        for (let k = 0; k < 4; k++) {
          // distance normalisée par la taille du quart (case non carrée : zones elliptiques)
          const du = (u - zc[k][0]) / 0.5, dv = (w - zc[k][1]) / 0.5;
          if (du * du + dv * dv <= 0.36) { z[k] += v; zn[k] += 1; }
        }
      }
    }
    ink.push(s / (cellW * cellH));
    shape.push(z.map((v, k) => (zn[k] ? v / zn[k] : 0)));
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = true;
  texture.colorSpace = THREE.NoColorSpace;
  const index = new Map(chars.map((c, i) => [c, i]));
  return { texture, cellW, cellH, index, ink, shape, count: chars.length, fontPx };
}
