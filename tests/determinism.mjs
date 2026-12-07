// Même graine → même arbre ; graines différentes → arbres différents.
import { generateTreeSync, treeHash } from '../src/scene/tree/generator.js';

const seeds = ['sakura', 'k3f9a2', '42', 'hanami', 'yoshino'];
const hashes = new Map();
let ok = true;
for (const s of seeds) {
  const t0 = performance.now();
  const a = generateTreeSync(s);
  const ms = performance.now() - t0;
  const b = generateTreeSync(s);
  const ha = treeHash(a), hb = treeHash(b);
  if (ha !== hb) { ok = false; console.error(`ÉCHEC ${s}: ${ha} ≠ ${hb}`); }
  if (hashes.has(ha)) { ok = false; console.error(`ÉCHEC ${s} identique à ${hashes.get(ha)}`); }
  hashes.set(ha, s);
  const trunkR = a.nodes[0].r.toFixed(3);
  const w = (a.bbMax[0] - a.bbMin[0]).toFixed(1), d = (a.bbMax[2] - a.bbMin[2]).toFixed(1), h = a.bbMax[1].toFixed(1);
  console.log(`${s.padEnd(8)} ${ha}  nœuds=${a.nodes.length} pointes=${a.tips.length} chaînes=${a.chains.length} lobes=${a.lobes.length} r_tronc=${trunkR} l×p×h=${w}×${d}×${h} m  ${ms.toFixed(0)} ms`);
}
console.log(ok ? 'OK : déterminisme vérifié' : 'ÉCHEC');
process.exit(ok ? 0 : 1);
