// Course du soleil sur le cycle jour/nuit : la SEULE source de l'état du ciel et de la lumière (session 7).
// Tout se lit sur la hauteur du soleil, continue et périodique, prolongée sous l'horizon : poids des moments
// (aube, jour, couchant, nuit), lumière du jour, nuit (étoiles, lune, liseré), et la lune elle-même, qui suit le
// soleil en opposition (elle monte pendant que le soleil est sous l'horizon). Le passage 1 → 0 du cycle tombe au
// milieu de la nuit et ne se voit pas : la hauteur et l'azimut sont des fonctions périodiques du jour.
// Repères (comme les ciels procéduraux courants) : crépuscule civil de 0 à −6°, nautique de −6 à −12°.
// Module pur (sans three.js) : utilisé par sky.js, cycles.js et tests/sky-cycle.mjs.

const DEG = Math.PI / 180;

// Pensée pour la vue de départ (caméra à l'azimut 20°, regard vers −110° dans le plan xz) : lever derrière la
// caméra à droite, passage à gauche de la vue (culmination ≈ 38°), coucher dans le champ, ≈ 22° à gauche de l'axe.
export const SUN = {
  riseAz: 30 * DEG,       // azimut du lever (atan2(z, x), radians)
  setAz: -132 * DEG,      // azimut du coucher
  elMax: 38 * DEG,        // hauteur à la culmination (assez bas pour que la lueur atteigne le ciel visible)
  elMin: -32 * DEG,       // hauteur au plus bas (minuit) : −12° atteint ≈ 0,085 jour après le coucher
  rise: 0.025,            // jour du lever (hauteur 0)
  set: 0.515,             // jour du coucher (hauteur 0)
  minLightEl: 6 * DEG,    // l'ombrage de la scène ne descend pas sous cette hauteur
};

// Seuils en degrés de hauteur du soleil (réglage du cycle entier : tout le reste en découle)
export const SKY_STEPS = {
  night: [-2.5, -13.5],   // nuit : 0 au-dessus de −2,5°, 1 sous −13,5° (milieu vers −8° : le couchant survit au soleil)
  glow: [14, 4],          // aube / couchant : naît sous 14°, plein sous 4° (puis la nuit le remplace)
  daylight: [-5.5, 5.5],  // lumière du jour sur la scène
};

// exposant de la course du soleil autour du coucher (1,4 = comme le matin) : plus haut, le soleil s'attarde près de
// l'horizon et le couchant dure plus longtemps (session 7 ter, demande de l'utilisateur)
const EVENING = 2.2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap1 = (x) => ((x % 1) + 1) % 1;

const DAY_LEN = SUN.set - SUN.rise;                 // part du cycle où le soleil est levé
const NIGHT_LEN = 1 - DAY_LEN;
const SPAN = (((SUN.setAz - SUN.riseAz) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); // lever → coucher par la gauche
const BACK = 2 * Math.PI - SPAN;                    // coucher → lever, sous l'horizon
// azimut de nuit : g(0) = 0, g'(0) = 0 (le soleil ralentit en se couchant, comme le jour), g(1) = 1, et g'(1) égale la
// vitesse du jour au lever (raccord sans cassure) : g(u) = a u² + b u³
const K_RISE = (2.2 * SPAN / DAY_LEN) / (BACK / NIGHT_LEN);
const GB = K_RISE - 2, GA = 1 - GB;

/**
 * Position du soleil au jour `day` (0–1, périodique).
 * Renvoie { el (rad), az (rad), up (soleil levé), u (avancée dans l'arc du jour ou de la nuit, 0–1), rising }.
 */
export function sunPosition(day, o = {}) {
  const d = wrap1(day - SUN.rise);                // 0 au lever
  let el, az, up, u;
  if (d < DAY_LEN) {
    u = d / DAY_LEN; up = true;
    // le soleil s'attarde près de l'horizon (sin^1,4 : pente nulle à l'horizon, comme la nuit) ; le soir, plus encore
    // (exposant qui monte jusqu'à EVENING : le couchant dure plus longtemps, le matin ne change pas)
    el = SUN.elMax * Math.pow(Math.sin(Math.PI * u), 1.4 + (EVENING - 1.4) * smooth(0.5, 1, u));
    az = SUN.riseAz + SPAN * (1 - Math.pow(1 - u, 2.2));
  } else {
    u = (d - DAY_LEN) / NIGHT_LEN; up = false;
    el = SUN.elMin * Math.pow(Math.sin(Math.PI * u), 1.4 + (EVENING - 1.4) * (1 - smooth(0, 0.5, u)));
    az = SUN.setAz + BACK * (GA * u * u + GB * u * u * u);
  }
  o.el = el; o.az = az; o.up = up; o.u = u;
  o.rising = up ? u < 0.5 : u >= 0.5;             // le matin : de minuit à midi
  return o;
}

/** Direction du soleil (vecteur unitaire, y vers le haut), dans un objet { x, y, z } (Vector3 accepté). */
export function sunVector(el, az, out) {
  out.x = Math.cos(el) * Math.cos(az); out.y = Math.sin(el); out.z = Math.cos(el) * Math.sin(az);
  return out;
}

/**
 * État du cycle, tout dérivé de la hauteur du soleil :
 *  weights { dawn, day, dusk, night } (somme 1), night, daylight, et la lune (m : 0 au lever, 1 au coucher ; el01).
 */
export function skyPhase(day, o = {}) {
  const p = sunPosition(day, o.sun || (o.sun = {}));
  const h = p.el / DEG;
  const night = smooth(SKY_STEPS.night[0], SKY_STEPS.night[1], h);
  const glow = smooth(SKY_STEPS.glow[0], SKY_STEPS.glow[1], h) * (1 - night);
  // aube le matin, couchant le soir : la bascule tombe à midi et à minuit, où ce poids est nul
  const w = o.weights || (o.weights = {});
  w.dawn = p.rising ? glow : 0;
  w.dusk = p.rising ? 0 : glow;
  w.night = night;
  w.day = Math.max(0, 1 - glow - night);
  o.elDeg = h;
  o.night = night;
  o.daylight = smooth(SKY_STEPS.daylight[0], SKY_STEPS.daylight[1], h);
  // lune en opposition : elle monte au coucher du soleil, culmine à minuit, se couche au lever ; le jour, elle
  // revient sous l'horizon (m redescend de 1 à 0) : sa position reste continue sur tout le cycle
  o.moonM = p.up ? 1 - p.u : p.u;
  o.moonEl01 = p.up ? 0 : Math.sin(Math.PI * p.u);
  return o;
}

/** Jour (0–1) où le soleil passe la hauteur `deg` (degrés), en montant (rising) ou en descendant. */
export function dayAtElevation(deg, rising) {
  const el = deg * DEG;
  // arc où chercher : le jour si deg ≥ 0, la nuit sinon ; montée ou descente selon `rising`
  const [a, b] = deg >= 0
    ? (rising ? [SUN.rise, SUN.rise + DAY_LEN / 2] : [SUN.rise + DAY_LEN / 2, SUN.set])
    : (rising ? [SUN.set + NIGHT_LEN / 2, SUN.set + NIGHT_LEN] : [SUN.set, SUN.set + NIGHT_LEN / 2]);
  let lo = a, hi = b;
  const tmp = {};
  const f = (x) => sunPosition(x, tmp).el - el;
  const inc = f(b) > f(a);
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if ((f(m) < 0) === inc) lo = m; else hi = m;
  }
  return wrap1((lo + hi) / 2);
}
