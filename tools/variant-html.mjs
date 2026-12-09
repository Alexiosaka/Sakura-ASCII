// Copie du HTML avec des réglages surchargés, pour comparer des variantes sans reconstruire.
// Les surcharges sont appliquées juste après le bloc de réglages (window.SAKURA_CONFIG), clé par clé :
//   parseSets('SHAPES.sdfDots=true,PAINT.strength=0.5,CELL_WIDTH=9') → { 'SHAPES.sdfDots': true, … }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function parseSets(str) {
  const out = {};
  if (!str) return out;
  for (const part of str.split(',')) {
    const [k, v] = part.split('=');
    if (!k) continue;
    out[k.trim()] = JSON.parse(v.trim());
  }
  return out;
}

/** Écrit une copie de `html` avec les surcharges `sets` et renvoie son chemin (dossier temporaire). */
export function makeVariant(html, sets, label = 'variante') {
  const src = fs.readFileSync(html, 'utf8');
  if (!Object.keys(sets).length) return html;
  const at = src.indexOf('window.SAKURA_CONFIG');
  const end = src.indexOf('</script>', at);
  if (at < 0 || end < 0) throw new Error('bloc de réglages introuvable');
  const js = `<script>(function (sets) { const c = window.SAKURA_CONFIG; for (const k in sets) { const p = k.split('.'); let o = c; `
    + `for (let i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = sets[k]; } })(${JSON.stringify(sets)});</script>`;
  const out = src.slice(0, end + 9) + js + src.slice(end + 9);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sakura-variant-'));
  const f = path.join(dir, `sakura-${label}.html`);
  fs.writeFileSync(f, out);
  return f;
}
