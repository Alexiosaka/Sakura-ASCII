// Écrit une copie du HTML avec des réglages surchargés et affiche son chemin (pour verify.mjs --html).
//   node tools/make-variant.mjs <html> <nom> 'SHAPES.sdfDots=true,CELL_WIDTH=9'
import path from 'node:path';
import { makeVariant, parseSets } from './variant-html.mjs';
const [html, name, sets] = process.argv.slice(2);
console.log(makeVariant(path.resolve(html), parseSets(sets || ''), name));
