// Cycles lents : floraison (bourgeons → pleine floraison → chute → repos) et jour/nuit.
// Contrôles : pause, vitesse (×1 à ×32), phase suivante.

export const BLOOM_PHASES = [
  { name: 'bourgeons', start: 0.0 },
  { name: 'éclosion', start: 0.12 },
  { name: 'pleine floraison', start: 0.25 },
  { name: 'chute des pétales', start: 0.6 },
  { name: 'repos', start: 0.85 },
];

export const DAY_PHASES = [
  { name: 'aube', start: 0.0 },
  { name: 'jour', start: 0.1 },
  { name: 'crépuscule', start: 0.45 },
  { name: 'nuit', start: 0.55 },
];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function phaseIndex(phases, p) {
  let i = 0;
  while (i + 1 < phases.length && p >= phases[i + 1].start) i++;
  return i;
}

export class Cycles {
  constructor(cfg) {
    this.bloomSeconds = cfg.BLOOM_CYCLE_SECONDS;
    this.daySeconds = cfg.DAY_CYCLE_SECONDS;
    this.bloom = 0.3;  // départ : pleine floraison
    this.day = 0.2;    // départ : en journée
    this.speed = 1;
    this.paused = false;
  }

  update(dt) {
    if (this.paused) return;
    this.bloom = (this.bloom + (dt * this.speed) / this.bloomSeconds) % 1;
    this.day = (this.day + (dt * this.speed) / this.daySeconds) % 1;
  }

  togglePause() { this.paused = !this.paused; return this.paused; }
  faster() { this.speed = Math.min(32, this.speed * 2); return this.speed; }
  slower() { this.speed = Math.max(1, this.speed / 2); return this.speed; }

  nextBloom() {
    const i = phaseIndex(BLOOM_PHASES, this.bloom);
    this.bloom = BLOOM_PHASES[(i + 1) % BLOOM_PHASES.length].start + 0.001;
    return this.bloomPhaseName;
  }
  nextDay() {
    const i = phaseIndex(DAY_PHASES, this.day);
    this.day = DAY_PHASES[(i + 1) % DAY_PHASES.length].start + 0.001;
    return this.dayPhaseName;
  }

  get bloomPhaseName() { return BLOOM_PHASES[phaseIndex(BLOOM_PHASES, this.bloom)].name; }
  get dayPhaseName() { return DAY_PHASES[phaseIndex(DAY_PHASES, this.day)].name; }

  /**
   * État des fleurs :
   *  thin    : 0 = toutes les grappes, 1 = aucune (elles apparaissent/disparaissent dans un ordre aléatoire fixe)
   *  budness : 1 = bourgeons serrés rose profond, 0 = fleurs ouvertes
   *  petalRate : multiplicateur du nombre de pétales détachés (1 = pleine floraison)
   */
  bloomState() {
    const p = this.bloom;
    let thin, budness, petalRate;
    if (p < 0.12) {          // les bourgeons apparaissent
      thin = 1 - smooth(0, 0.1, p); budness = 1; petalRate = 0;
    } else if (p < 0.25) {   // ils s'ouvrent
      thin = 0; budness = 1 - smooth(0.12, 0.25, p); petalRate = 0.2 * smooth(0.18, 0.25, p);
    } else if (p < 0.6) {    // pleine floraison
      thin = 0; budness = 0; petalRate = 1;
    } else if (p < 0.85) {   // chute : les grappes fondent, pluie de pétales
      thin = smooth(0.6, 0.83, p); budness = 0; petalRate = 4 * (1 - smooth(0.75, 0.85, p)) + 1;
    } else {                 // repos : branches nues
      thin = 1; budness = 1; petalRate = 0;
    }
    return { thin, budness, petalRate };
  }
}
