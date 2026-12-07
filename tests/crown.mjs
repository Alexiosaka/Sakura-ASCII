// Vérifie que la couronne est d'un seul tenant pour 300 graines.
import { generateTreeSync, connectLobes } from '../src/scene/tree/generator.js';
let bridged = 0, n = 300, maxLobes = 0;
for (let i = 0; i < n; i++) {
  const t = generateTreeSync('g' + i);
  if (t.lobes.some((l) => l.bridge)) bridged++;
  maxLobes = Math.max(maxLobes, t.lobes.length);
  // recompte : un nouvel appel ne doit rien ajouter
  const before = t.lobes.length;
  connectLobes(t.lobes, { range: () => 1 });
  if (t.lobes.length !== before) { console.error('ÉCHEC : couronne encore disjointe pour g' + i); process.exit(1); }
}
console.log(`OK : ${n} couronnes d'un seul tenant (${bridged} ont reçu un lobe de liaison, max ${maxLobes} lobes)`);
