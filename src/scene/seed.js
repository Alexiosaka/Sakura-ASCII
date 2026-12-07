// Graine lue et écrite dans l'URL (#seed=…) pour reproduire et partager un arbre précis.

/** Longueur maximale d'une graine (saisie ou lue dans l'URL). */
export const SEED_MAX_LENGTH = 32;

/**
 * Contrôle une graine saisie : { seed } si elle est valable, { error } sinon.
 * Espaces de début et de fin ignorés ; vide, trop longue ou caractères de contrôle refusés.
 */
export function checkSeed(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { error: 'graine vide' };
  if ([...s].length > SEED_MAX_LENGTH) return { error: `${SEED_MAX_LENGTH} caractères au plus` };
  if (/[\u0000-\u001f\u007f]/.test(s)) return { error: 'caractère invalide' };
  return { seed: s };
}

export function readSeed() {
  const m = /(?:^#|[#&])seed=([^&]*)/.exec(location.hash);
  if (!m) return null;
  let s;
  try { s = decodeURIComponent(m[1]); } catch { s = m[1]; }
  // une graine trop longue dans un lien est tronquée plutôt que refusée
  s = [...s.trim()].slice(0, SEED_MAX_LENGTH).join('').trim();
  return checkSeed(s).seed || null;
}

export function randomSeed() {
  const a = crypto.getRandomValues(new Uint32Array(1))[0];
  return a.toString(36).padStart(6, '0').slice(-6);
}

export function writeSeed(seed) {
  const h = `#seed=${encodeURIComponent(seed)}`;
  if (location.hash === h) return;
  try {
    history.replaceState(null, '', h);
  } catch {
    location.hash = h; // repli (déclenche hashchange, ignoré si la graine ne change pas)
  }
}
