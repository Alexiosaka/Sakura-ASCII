# Sakura ASCII

Un cerisier en fleurs en 3D, dessiné en caractères et en formes sur une grille, avec un cycle complet
jour / couchant / nuit / aube et un cycle de floraison. Tout tient dans un seul fichier HTML qui s'ouvre
directement dans le navigateur.

**[Voir le cerisier en ligne](https://alexiosaka.github.io/Sakura-ASCII/)**

![Le cerisier au couchant](docs/couchant.png)

![Jour, couchant, nuit](docs/jour-couchant-nuit.png)

## Ouvrir

Ouvrez [la version en ligne](https://alexiosaka.github.io/Sakura-ASCII/), ou téléchargez `sakura-ascii.html` et ouvrez-le dans un navigateur récent avec WebGL 2 (testé avec Edge et Chrome).
Il n'y a rien à installer, et il fonctionne aussi hors ligne, en `file://`. Il est pensé pour un écran d'ordinateur.

Chaque arbre est tiré d'une graine. Elle s'affiche en haut à droite et se retrouve dans l'adresse
(`sakura-ascii.html#seed=sakura`) : la même graine redonne le même arbre.

## Commandes

| Action | Effet |
|---|---|
| Glisser | tourner autour de l'arbre |
| Molette | zoomer |
| Clic sur la couronne | secouer l'arbre (des pétales se détachent) |
| Clic près d'une branche nue | faire éclore des fleurs |
| Double-clic sur la graine | saisir une graine |
| `R` | nouvel arbre |
| `Espace` | pause des cycles |
| `+` / `-` | vitesse des cycles (×1 à ×32) |
| `N` | moment suivant (aube, jour, crépuscule, nuit) |
| `B` | étape de floraison suivante |
| `F` | compteur d'images par seconde |
| `H` | aide |
| `Échap` | quitter le mode AFK |

Après 30 secondes sans souris ni clavier, la caméra tourne seule autour de l'arbre (mode AFK).

## Réglages

Le haut du fichier HTML contient un bloc `window.SAKURA_CONFIG` commenté : modifiez une valeur, enregistrez,
rechargez la page. Rien n'est à reconstruire. Une valeur absente ou hors bornes reprend sa valeur par défaut.
Quelques exemples :

| Réglage | Rôle |
|---|---|
| `DAY_CYCLE_SECONDS` | durée d'un jour complet (240 s par défaut) |
| `FLOWER_DENSITY` | densité des grappes de fleurs |
| `PAINT.body` | matière opaque de la couronne et du bois (0 = voile léger) |
| `SHAPES.fineRows` | trame fine des fleurs, plus dense que le décor (0 = un rond par case) |
| `SKY.sunset` | intensité du couchant |
| `AFK_SECONDS` | inactivité avant la rotation automatique (0 = jamais) |

## Comment c'est fait

- La scène (arbre procédural, fleurs, pétales, herbe, montagnes, ciel) est rendue avec [three.js](https://threejs.org)
  dans des cibles hors écran : intensité, ton et famille de chaque échantillon, au lieu d'une image en couleur.
- Ces données sont ramenées à la grille de caractères. Une passe d'état choisit, pour chaque case, la famille
  à dessiner et son caractère. Elle garde une mémoire d'une image à l'autre, ce qui évite le fourmillement
  quand la caméra tourne.
- La passe finale dessine les caractères et les formes (ronds au rayon continu, traits) sur le ciel et sur
  la matière des objets. Les fleurs ont une trame deux fois plus fine que le décor.
- Le cycle du ciel et de la lumière dérive entièrement de la hauteur du soleil, continue et périodique,
  prolongée sous l'horizon pour l'aube et le crépuscule.

## Développer

Il faut [Node.js](https://nodejs.org) (version récente).

```sh
npm install
npm run build      # écrit sakura-ascii.html (bloc de réglages + bundle esbuild, three.js inclus)
npm run dev        # reconstruit à chaque modification
npm test           # déterminisme des arbres, couronnes, continuité du cycle jour/nuit
```

Les vérifications visuelles et de performance pilotent l'Edge ou le Chrome installés (Playwright, sans
téléchargement de navigateur) :

```sh
node tests/verify.mjs smoke        # chargement, console, captures
node tests/verify.mjs stability    # cases qui clignotent, zones immobiles
node tests/verify.mjs perf         # images par seconde en 1080p, au calme et sous pluie de pétales
node tests/verify.mjs cycle        # le matin, de la nuit au jour, sans saut ni retour en arrière
node tests/verify.mjs occlusion    # rien de ce qui est derrière l'arbre ne se voit à travers
```

| Dossier | Contenu |
|---|---|
| `src/` | code source : rendu ASCII (`src/ascii/`), scène (`src/scene/`), réglages (`src/config.js`) |
| `tests/` | tests automatiques |
| `tools/` | outils de capture, de mesure et de comparaison |
| `shots/` | captures, planches et vidéos de chaque session de travail |
| `NOTES-SESSION.md` | journal de développement détaillé (décisions, mesures, pistes ouvertes) |

## Licence

[MIT](LICENSE) © 2026 Alexios. three.js, inclus dans `sakura-ascii.html`, est lui aussi sous licence MIT.

---

by Alexios
