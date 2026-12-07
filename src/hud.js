// Interface discrète : aide en bas (s'efface), compteur FPS, graine (modifiable au double-clic),
// bouton « nouvel arbre », messages.
import { checkSeed, SEED_MAX_LENGTH } from './scene/seed.js';

export const HELP_TEXT =
  'glisser : tourner · molette : zoom · clic : secouer · clic sur une branche : faire fleurir\n' +
  'R : nouvel arbre · espace : pause des cycles · + / - : vitesse · N : jour/nuit suivant · B : floraison suivante · F : FPS · H : aide · Échap : quitter le mode AFK';

export function createHud({ helpSeconds, reducedMotion }) {
  const $ = (id) => document.getElementById(id);
  const help = $('help'), fps = $('fps'), seedEl = $('seed'), notice = $('notice'), regrow = $('regrow');
  help.textContent = HELP_TEXT;

  // graine : « graine p15cg0 » ; un double-clic remplace la valeur par un champ de saisie
  seedEl.textContent = '';
  const seedHint = document.createElement('span');
  seedHint.className = 'seed-hint';
  seedHint.setAttribute('aria-live', 'polite');
  const seedValue = document.createElement('span');
  seedValue.className = 'seed-value';
  seedEl.append(seedHint, 'graine ', seedValue);
  let currentSeed = '';
  let seedInput = null, hintTimer = 0;
  const seedEdit = { canEdit: () => true, onSubmit: () => {} };
  const showHint = (text) => {
    seedHint.textContent = text ? `${text} · ` : '';
    clearTimeout(hintTimer);
    if (text) hintTimer = setTimeout(() => { seedHint.textContent = ''; seedInput?.classList.remove('invalid'); }, 2500);
  };
  const closeSeedEdit = () => {
    if (!seedInput) return;
    const input = seedInput;
    seedInput = null;
    showHint('');
    input.replaceWith(seedValue);
    seedEl.classList.remove('editing');
  };
  const openSeedEdit = () => {
    if (seedInput || !seedEdit.canEdit()) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'seed-input';
    input.value = currentSeed;
    input.maxLength = SEED_MAX_LENGTH * 2; // la limite réelle (en caractères) est contrôlée à la validation
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `Graine de l'arbre (1 à ${SEED_MAX_LENGTH} caractères). Entrée pour valider, Échap pour annuler.`);
    input.size = Math.max(6, Math.min(SEED_MAX_LENGTH, [...currentSeed].length + 1));
    input.addEventListener('input', () => {
      input.size = Math.max(6, Math.min(SEED_MAX_LENGTH, [...input.value].length + 1));
      input.classList.remove('invalid');
      showHint('');
    });
    input.addEventListener('keydown', (e) => {
      // la touche remonte jusqu'à la page (elle compte comme une activité pour le mode AFK),
      // mais le gestionnaire des raccourcis ignore tout ce qui vient d'un champ de saisie
      if (e.key === 'Enter') {
        e.preventDefault();
        const r = checkSeed(input.value);
        if (r.error) {
          input.classList.remove('invalid');
          void input.offsetWidth; // relance la petite animation de refus
          input.classList.add('invalid');
          showHint(r.error);
          return;
        }
        closeSeedEdit();
        if (r.seed !== currentSeed) seedEdit.onSubmit(r.seed);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSeedEdit();
      }
    });
    // clic ailleurs (ou perte du focus) : on annule
    input.addEventListener('blur', closeSeedEdit);
    seedValue.replaceWith(input);
    seedEl.classList.add('editing');
    seedInput = input;
    input.focus();
    input.select();
  };
  seedEl.addEventListener('dblclick', (e) => { e.preventDefault(); openSeedEdit(); });
  seedEl.addEventListener('keydown', (e) => {
    if (e.target === seedEl && (e.key === 'Enter' || e.key === 'F2')) { e.preventDefault(); e.stopPropagation(); openSeedEdit(); }
  });
  let helpTimer = 0, noticeTimer = 0;
  const showHelp = (seconds = helpSeconds) => {
    help.classList.remove('hidden');
    clearTimeout(helpTimer);
    if (seconds > 0) helpTimer = setTimeout(() => help.classList.add('hidden'), seconds * 1000);
  };
  showHelp();

  let frames = 0, lastT = performance.now(), worst = 0, prev = performance.now();
  let extra = '';
  return {
    regrowButton: regrow,
    toggleHelp() {
      if (help.classList.contains('hidden')) showHelp(Math.max(helpSeconds, 6)); else help.classList.add('hidden');
    },
    toggleFps() { fps.hidden = !fps.hidden; },
    get fpsVisible() { return !fps.hidden; },
    setSeed(seed) { currentSeed = seed; seedValue.textContent = seed; },
    /** Branche la saisie de graine : canEdit() autorise le double-clic, onSubmit(graine) la plante. */
    setSeedEditor({ canEdit, onSubmit }) { seedEdit.canEdit = canEdit; seedEdit.onSubmit = onSubmit; },
    /** Vrai pendant la saisie d'une graine (les raccourcis clavier sont alors inactifs). */
    get editingSeed() { return !!seedInput; },
    cancelSeedEdit: closeSeedEdit,
    /** Ouvre la saisie (tests). */
    openSeedEdit,
    setStatus(text) { extra = text; },
    notify(text, seconds = 12) {
      if (!text) return;
      notice.textContent = text;
      notice.hidden = false;
      clearTimeout(noticeTimer);
      if (seconds > 0) noticeTimer = setTimeout(() => { notice.hidden = true; }, seconds * 1000);
    },
    /** à appeler à chaque image rendue */
    frame(now) {
      frames++;
      worst = Math.max(worst, now - prev);
      prev = now;
      if (now - lastT >= 500) {
        const f = (frames * 1000) / (now - lastT);
        this.lastFps = f;
        if (!fps.hidden) fps.textContent = `${f.toFixed(0).padStart(3)} fps   pire image ${worst.toFixed(0)} ms${extra ? '   ' + extra : ''}`;
        frames = 0; lastT = now; worst = 0;
      }
    },
    lastFps: 0,
    reducedMotion,
  };
}
