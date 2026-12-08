// Construit sakura-ascii.html : un seul fichier autonome.
//   1. bloc de réglages (src/config.js) copié tel quel, commentaires compris ;
//   2. bundle esbuild (three.js inclus) minifié, en <script> classique (OK en file://).
// Usage : node build.mjs [--watch]
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(root, 'sakura-ascii.html');
const CONFIG = path.join(root, 'src/config.js');
const TEMPLATE = path.join(root, 'src/index.template.html');
const watch = process.argv.includes('--watch');

async function checkConfig(src) {
  const commentLines = src.split('\n').filter((l) => l.includes('//') || l.trim().startsWith('/*') || l.trim().startsWith('*')).length;
  if (commentLines < 20) throw new Error('src/config.js a perdu ses commentaires.');
  const sandbox = { window: {} };
  vm.runInNewContext(src, sandbox, { filename: 'config.js' });
  const { DEFAULTS } = await import(pathToFileURL(path.join(root, 'src/config/defaults.js')).href + `?t=${Date.now()}`);
  const cfg = JSON.parse(JSON.stringify(sandbox.window.SAKURA_CONFIG));
  // Les deux fichiers doivent avoir les mêmes clés et des types compatibles ; les VALEURS
  // peuvent différer (un réglage modifié dans src/config.js ne bloque pas la reconstruction).
  const problems = [];
  const kind = (v) => (Array.isArray(v) ? 'tableau' : v === null ? 'null' : typeof v);
  const walk = (a, b, p) => {
    const ka = kind(a), kb = kind(b);
    if (ka !== kb) { problems.push(`${p} (${ka} au lieu de ${kb})`); return; }
    if (ka === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const q = p ? `${p}.${k}` : k;
        if (!(k in a)) problems.push(`${q} absente de src/config.js`);
        else if (!(k in b)) problems.push(`${q} absente de src/config/defaults.js`);
        else walk(a[k], b[k], q);
      }
    } else if (ka === 'tableau' && a.length && b.length) {
      // tableaux : longueur libre (une rampe peut avoir plus ou moins de paliers), éléments du même type
      const kinds = new Set(b.map(kind));
      a.forEach((v, i) => { if (!kinds.has(kind(v))) problems.push(`${p}[${i}] (${kind(v)} au lieu de ${[...kinds].join('/')})`); });
      if (Array.isArray(b[0])) a.forEach((v, i) => { if (Array.isArray(v)) walk(v, b[0], `${p}[${i}]`); });
    }
  };
  walk(cfg, DEFAULTS, '');
  if (problems.length) throw new Error(`src/config.js et src/config/defaults.js n'ont pas la même forme : ${problems.join(', ')}`);
  const differ = [];
  const diffWalk = (a, b, p) => {
    if (kind(a) === 'object') for (const k of Object.keys(b)) diffWalk(a[k], b[k], p ? `${p}.${k}` : k);
    else if (!isDeepStrictEqual(a, b)) differ.push(p);
  };
  diffWalk(cfg, DEFAULTS, '');
  if (differ.length) console.log(`[build] réglages différents des défauts (accepté) : ${differ.join(', ')}`);
}

// Icônes de l'onglet : PNG de assets/, intégrés en data URI (le fichier reste autonome).
// Contrôle : signature PNG et dimensions lues dans l'en-tête IHDR.
const ICONS = [32, 64, 180];
function iconDataUri(size) {
  const f = path.join(root, 'assets', `favicon-${size}.png`);
  if (!fs.existsSync(f)) throw new Error(`icône absente : assets/favicon-${size}.png`);
  const buf = fs.readFileSync(f);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig) || buf.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error(`assets/favicon-${size}.png n'est pas un PNG valide`);
  }
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (w !== size || h !== size) throw new Error(`assets/favicon-${size}.png mesure ${w}×${h} au lieu de ${size}×${size}`);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

async function assemble(bundle) {
  const configSrc = fs.readFileSync(CONFIG, 'utf8').trim();
  await checkConfig(configSrc);
  let tpl = fs.readFileSync(TEMPLATE, 'utf8');
  for (const size of ICONS) {
    const mark = `@@ICON_${size}@@`;
    if (!tpl.includes(mark)) throw new Error(`repère ${mark} absent du gabarit`);
    tpl = tpl.replace(mark, () => iconDataUri(size));
  }
  const safeBundle = bundle.replace(/<\/script/gi, '<\\/script');
  const html = tpl
    .replace('/*@@CONFIG@@*/', () => configSrc)
    .replace('/*@@BUNDLE@@*/', () => safeBundle);
  fs.writeFileSync(OUT, html);
  const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
  console.log(`[build] ${path.basename(OUT)} écrit (${kb} Ko)`);
}

const options = {
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  write: false,
  legalComments: 'inline',
  logLevel: 'warning',
};

if (watch) {
  let last = null;
  const ctx = await esbuild.context({
    ...options,
    plugins: [{
      name: 'assemble',
      setup(build) {
        build.onEnd(async (res) => {
          if (res.errors.length) return;
          last = res.outputFiles[0].text;
          try { await assemble(last); } catch (e) { console.error('[build]', e.message); }
        });
      },
    }],
  });
  await ctx.watch();
  for (const f of [CONFIG, TEMPLATE, ...ICONS.map((s) => path.join(root, "assets", `favicon-${s}.png`))]) {
    fs.watch(f, () => { if (last) assemble(last).catch((e) => console.error('[build]', e.message)); });
  }
  console.log('[build] surveillance active (Ctrl+C pour arrêter)');
} else {
  const res = await esbuild.build(options);
  await assemble(res.outputFiles[0].text);
}
