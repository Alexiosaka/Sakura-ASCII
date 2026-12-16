// Mesures finales de la session 7 : lance la batterie de verify.mjs (3 passages là où la stabilité et la perf se
// jouent) et écrit tout dans un fichier.   node tools/session7-measures.mjs <sortie.txt> [groupe…]
// Groupes : test, slide, stability, perf, contours, occlusion, cycle, autres (par défaut : tous).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [outArg, ...groups] = process.argv.slice(2);
const OUT = path.resolve(outArg || 'shots/session7/mesures-finales.txt');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const want = (g) => !groups.length || groups.includes(g);
const runs = [];
if (want('test')) runs.push(['npm test', 'npm', ['test']]);
if (want('slide')) runs.push(['slide --runs 3', 'node', ['tests/verify.mjs', 'slide', '--runs', '3']]);
if (want('stability')) for (let i = 0; i < 3; i++) runs.push(['stability', 'node', ['tests/verify.mjs', 'stability']]);
if (want('perf')) for (let i = 0; i < 3; i++) runs.push(['perf', 'node', ['tests/verify.mjs', 'perf']]);
if (want('contours')) for (let i = 0; i < 3; i++) runs.push(['contours', 'node', ['tests/verify.mjs', 'contours']]);
if (want('occlusion')) for (let i = 0; i < 3; i++) runs.push(['occlusion', 'node', ['tests/verify.mjs', 'occlusion']]);
if (want('cycle')) runs.push(['cycle', 'node', ['tests/verify.mjs', 'cycle']]);
if (want('autres')) {
  for (const m of ['palette', 'smoke', 'step6', 'a11y', 'config', 'controls', 'afk', 'seed']) runs.push([m, 'node', ['tests/verify.mjs', m]]);
  runs.push(['pulse jour --runs 3', 'node', ['tests/verify.mjs', 'pulse', 'jour', '--runs', '3']]);
  runs.push(['seeds 6', 'node', ['tests/verify.mjs', 'seeds', '6']]);
}
fs.writeFileSync(OUT, '');
for (const [label, cmd, a] of runs) {
  const t0 = Date.now();
  const r = spawnSync(cmd, a, { encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 << 20 });
  const txt = `===== ${label} (${((Date.now() - t0) / 1000).toFixed(0)} s, code ${r.status})\n${r.stdout || ''}${r.stderr ? r.stderr.split('\n').filter((l) => !/^\s+at /.test(l)).join('\n') : ''}\n`;
  fs.appendFileSync(OUT, txt);
  console.log(`${label} : code ${r.status}`);
}
console.log('fin');
