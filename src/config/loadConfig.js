// Fusionne window.SAKURA_CONFIG (bloc de réglages en tête du HTML) avec les défauts.
// Chaque clé est contrôlée : type, bornes, couleurs #rrggbb, glyphes d'un seul caractère.
import { DEFAULTS, RANGES } from './defaults.js';

const HEX = /^#[0-9a-f]{6}$/i;
const isGlyph = (s) => typeof s === 'string' && [...s].length === 1;

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function validArray(def, usr) {
  if (!Array.isArray(usr) || usr.length === 0) return false;
  if (Array.isArray(def[0])) {
    return usr.every((lvl) => Array.isArray(lvl) && lvl.length > 0 && lvl.every(isGlyph));
  }
  if (typeof def[0] === 'string') {
    return usr.length === def.length && usr.every(isGlyph);
  }
  // tailles (ronds, tirets) : autant de nombres que par défaut, entre 0 et 2
  if (typeof def[0] === 'number') {
    return usr.length === def.length && usr.every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 2);
  }
  return false;
}

function merge(def, usr, path, msgs) {
  if (usr === undefined) return clone(def);
  if (Array.isArray(def)) {
    if (validArray(def, usr)) return clone(usr);
    msgs.push(`${path} invalide`);
    return clone(def);
  }
  if (def && typeof def === 'object') {
    if (!usr || typeof usr !== 'object' || Array.isArray(usr)) {
      msgs.push(`${path} invalide`);
      return clone(def);
    }
    const out = {};
    for (const k of Object.keys(def)) out[k] = merge(def[k], usr[k], path ? `${path}.${k}` : k, msgs);
    for (const k of Object.keys(usr)) if (!(k in def)) msgs.push(`${path ? path + '.' : ''}${k} inconnu`);
    return out;
  }
  if (typeof def === 'number') {
    if (typeof usr !== 'number' || !Number.isFinite(usr)) {
      msgs.push(`${path} invalide`);
      return def;
    }
    const range = RANGES[path];
    if (range && (usr < range[0] || usr > range[1])) {
      msgs.push(`${path} hors bornes`);
      return Math.min(range[1], Math.max(range[0], usr));
    }
    return usr;
  }
  if (typeof def === 'boolean') {
    if (typeof usr !== 'boolean') {
      msgs.push(`${path} invalide`);
      return def;
    }
    return usr;
  }
  if (typeof def === 'string') {
    if (typeof usr !== 'string' || (HEX.test(def) && !HEX.test(usr))) {
      msgs.push(`${path} invalide`);
      return def;
    }
    return usr;
  }
  return def;
}

export function loadConfig() {
  const messages = [];
  const err = window.__SAKURA_CFG_ERR;
  const user = window.SAKURA_CONFIG;
  if (err && user === undefined) {
    messages.push(`réglages illisibles (ligne ${err.line}) : valeurs par défaut utilisées`);
  }
  const problems = [];
  const cfg = merge(DEFAULTS, user, '', problems);
  if (problems.length) {
    messages.push(`réglages corrigés (défaut repris) : ${problems.slice(0, 4).join(', ')}${problems.length > 4 ? '…' : ''}`);
  }
  // cohérence de la caméra
  const c = cfg.CAMERA;
  if (c.minDistance > c.maxDistance) [c.minDistance, c.maxDistance] = [c.maxDistance, c.minDistance];
  if (c.minPolarDeg > c.maxPolarDeg) [c.minPolarDeg, c.maxPolarDeg] = [c.maxPolarDeg, c.minPolarDeg];
  c.distance = Math.min(c.maxDistance, Math.max(c.minDistance, c.distance));
  cfg.SUPERSAMPLE = Math.round(cfg.SUPERSAMPLE);
  cfg.MAX_PETALS = Math.round(cfg.MAX_PETALS);
  return { cfg, messages };
}
