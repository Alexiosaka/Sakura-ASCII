// Atlas de glyphes dessiné une fois au démarrage (et à chaque changement de densité de pixels)
// sur un canvas 2D, avec les polices locales : aucune requête réseau.
import * as THREE from 'three';

export function buildGlyphAtlas(chars, { fontSize, fontFamily, lineHeight, dpr }) {
  const fontPx = Math.max(4, Math.round(fontSize * dpr));
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  const font = `${fontPx}px ${fontFamily}`;
  ctx.font = font;
  const cellW = Math.max(2, Math.round(ctx.measureText('M').width));
  const cellH = Math.max(2, Math.round(fontPx * lineHeight));
  canvas.width = cellW * chars.length;
  canvas.height = cellH;
  ctx = canvas.getContext('2d');
  // fond noir opaque : le canal rouge porte directement la couverture du glyphe
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chars.forEach((ch, i) => {
    if (ch !== ' ') ctx.fillText(ch, i * cellW + cellW / 2, cellH / 2 + fontPx * 0.04);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = true;
  texture.colorSpace = THREE.NoColorSpace;
  const index = new Map(chars.map((c, i) => [c, i]));
  return { texture, cellW, cellH, index, count: chars.length };
}
