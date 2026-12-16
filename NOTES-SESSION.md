# Sakura ASCII — notes de passation (sessions des 7 et 8 décembre 2026)

La session 3 (sections 1 à 6) a corrigé la géométrie, la densité et le comportement sans toucher au rendu ASCII.
La session 4 refond le rendu ASCII (phase 1 : prototype ; phase 2 : toute la scène, soleil, couchant, logo).
Les sections 1 à 4 décrivent l'état d'avant la session 4 ; les sections 5 (pipeline) et 6 (ouvert) sont à jour.

## Session 7 ter (16 décembre 2026) : grappes irrégulières — à lire en premier

- **Grappes** (`blossoms.js`) : en bout de rameau, 2 ou 3 bouquets décalés (rayon 0,05-0,2 m) au lieu d'une boule
  autour de la pointe ; fleurs un peu plus petites (0,045-0,095 m) ; regroupement pour le modelé `CLUMP_R` 0,3 → 0,2 ;
  normale de modelé = fleur 40 % + grappe 40 % + couronne 20 % (la grappe seule faisait des boules lisses, « barbe à
  papa »). **Essayé et retiré** : × 1,5 fleurs (p95 33 ms au couchant en 1080p ; même nombre de fleurs qu'avant :
  16,8 ms partout). Planches : `shots/session7/grappes/planche-grappes.png`, `zoom-grappes.png`.
- **Trame fine et stabilité** : le palier des fleurs et le contour de la couronne ne sont plus dessinés en trame fine,
  mais ils restaient dans l'état et y basculaient au vent (une case `·`/`∙` puis une case de contour clignotaient à
  chaque passage, de jour). En trame fine (`uFineRowsS`) : palier figé à « présent », pas de mode contour ; le halo des
  fleurs suit leur couverture, plus leur palier. `stability` : 0 case qui clignote (2 passages après correctif).
- **Couchant plus long et plus intense** (demande de l'utilisateur) : le soir, le soleil s'attarde près de l'horizon
  (exposant de la course 1,4 → 2,2 autour du coucher, `EVENING` dans `sunCourse.js` ; le matin ne change pas) ; la
  nuit commence plus bas (`SKY_STEPS.night` −2,5° → −13,5°) : moment fort (couchant > 0,5, soleil < 6°) 22,5 → 36 s à
  × 1. Dégradé × 1,35, monte plus haut (0,3 rad au lieu de 0,22), côté chaud plus large (exposant 1,25) ; cœur du
  soleil, lueur d'horizon et rayons renforcés. Touche N : « crépuscule » à 8° (le dégradé est là). Séquences :
  `shots/session7/couchant/sequence-long.png` ; vidéo `shots/session7/videos/couchant-x8-fixe.webm`.
- **Détail** : écorce (sillons en crête, lenticelles fines, crêtes éclairées, `treeMesh.js`), corps du bois × 1,9
  (l'écorce se lit dans la matière) ; chaque fleur se détache (cœur éclairé, pourtour sombre) ; fond doux moins flou
  (`PAINT.softness` 0,5). Planches `shots/session7/detail/`.
- **Perf** : la trame fine coûtait au couchant (calcul par pixel, et sur tout l'écran : une case vide porte la famille
  0). Passe dédiée `FINE_FRAG` (un texel par rond, `fineRT`), limitée aux cases non vides ; l'ancien plancher de bord
  n'est plus calculé quand le corps est actif ; `tStroke` compilé seulement avec les traits longs (limite de 16
  textures). Mesure alternée avec la session 6 (même fenêtre de temps) : 16,8 ms au 95e centile partout, 3 passages
  sur 3, pour les deux. Dans la batterie complète lancée juste après (`mesures-finales-ter.txt`), tout est à 33 ms, y
  compris au calme de jour : la machine décroche par moments (même la session 6 l'a fait une fois) ; à remesurer.
- **Validé par l'utilisateur** (16 décembre 2026) : corps opaque, trame fine, grappes, écorce, couchant.
- Batterie `mesures-finales-ter.txt` : 0 case qui clignote (9 / 9), traînée 0, fourmillement 3×3 jour 7,17 / 5,59,
  couchant 6,67 / 5,52, nuit 7,8 / 6,77 ; tronc à 120 images 0,26-0,30 dans un passage par moment ; occlusion 13 / 18
  (1 à 2 cases intérieures sur ~600 changent dans les vues « ciel ») ; contours de jour 5,7-7,1 % (corps du bois plus
  clair, rose plus profond que les traits clairs des montagnes) ; `cycle` vert.
- La perf est revenue à 60 i/s sur la machine (16,7 ms de médiane ; le plafond à 18,3 ms de l'après-midi a disparu).
- Batterie complète avant correctif de clignotement : `shots/session7/mesures-grappes.txt` (occlusion : 1 à 2 cases
  intérieures sur ~600 changent sans relief dans 5 vues sur 18 : couronne plus ajourée).

## Session 7 bis (16 décembre 2026) : l'arbre au centre — corps opaque et trame fine — à lire en premier

Retour de l'utilisateur sur la session 7 : « on voit toujours à travers, c'est pire, le masque est bof » ; puis, sur
un premier corps opaque : mieux, mais rose trop clair, trop de contraste ; l'arbre doit être magnifique de près ET de
loin ; les fleurs sont floues, il veut du détail ; idée : jouer sur la taille des pixels.
**Cause de fond** (mesurée de jour) : entre les ronds, le fond doux de la couronne valait 64 de luminosité, contre 45
pour la matière des montagnes et 39 pour le ciel : la couronne n'avait presque pas de matière propre, des ronds sur un
voile à peine plus clair que le fond. Aucun réglage de masque ne pouvait la rendre opaque.
**Fait** (réglages : `PAINT.body`, `SHAPES.fineRows` ; 0 pour revenir à la session 7) :
- **Corps opaque** (`PAINT.body` 0,32) : la couronne et le bois ont une vraie matière, couleur de famille éclairée
  (modelé × 0,6 à 1,08 selon la lumière), rose approfondi (× 1 ; 0,74 ; 0,86), teinte de l'heure à 30 %, plus sombre
  d'un quart en contre-jour (`setBacklit`). Silhouette nette anticrénelée au pixel (seuil de la couverture lissée,
  `fwidth`), aucun plancher ni anneau relevé : un trou montre l'arrière-plan tel quel. Ancien chemin (voile et
  plancher de bord) gardé quand `body` = 0. **Essayé et retiré** : liseré doré en contre-jour (contour néon) ; teinte
  de l'heure à 50 % (saumon à l'aube) ; corps à 0,5-0,6 (rose laiteux, trop de contraste).
- **Trame fine des fleurs** (`SHAPES.fineRows` 2) : dans les cases de fleurs, deux ronds empilés (pas presque carré
  5 × 4,5 px au lieu d'un rond par case 5 × 9) ; rayon (0,3 à 0,95 du pas) et éclat de chacun pris sur les fleurs
  qu'il couvre, lues dans le rendu de la scène (sous-échantillons de sa rangée, `tScene` / `tSceneCat`) : l'arbre est
  deux fois plus fin que le décor, et c'est la trame qui porte le modelé. Continu (pas de palier, pas de case qui
  bascule). Grain à l'échelle des fleurs dans `blossoms.js` (ancré sur la fleur au repos).
- La passe finale atteignait 17 textures (limite 16 de l'UHD 630 : écran noir) : `tStroke` n'est compilé qu'avec les
  traits longs (`#define LONG_STROKES`, `Pass(…, defines)`).
- `verify.mjs cycle` : le contrôle « pas de retour vers la nuit » s'arrête au début du jour (ensuite, le reflet de
  l'aube sur le corps s'efface : 1,75 niveau, affiché pour information).
**Mesures** (`shots/session7/mesures-corps-trame.txt`, 3 passages, pire / moyenne) : fourmillement 3×3 jour 6,38 /
5,35, couchant 5,77 / 5,62, nuit 7,62 / 7,1 ; 0 case qui clignote (×3) ; traînée 0 ; glissement à 6 images ≥ 0,3
partout ; tronc à 120 images : 0,235 (jour), 0,28 (nuit, 2 passages) ; occlusion 18 / 18 ; perf 18,3-18,4 ms
(plafond de la machine, comme l'ancien HTML) ; **contours de jour : 3,6-5 %** (le corps, plus sombre que les traits
clairs des montagnes derrière son bord : un objet opaque plus sombre que son fond, pas un liseré) ; couchant 1,3-1,7 %.
Scintillement de la couronne (`tools/shimmer-probe.mjs`, 40 images) : caméra fixe avec vent, écart moyen 1,2 niveau
(0,9 % des pixels > 24) contre 0,4 en session 6 ; en rotation 12,6 contre 6,8 (trame deux fois plus dense).
**Captures** : `shots/session7/arbre/planche-avant-apres.png` (session 6 / maintenant, jour, couchant, nuit, de près
et de loin), `zoom-avant-apres.png` ; vidéos `shots/session7/videos/` (rotation jour, rotation couchant, aube × 8).
Outils : `tools/tree-shots.mjs`, `tools/shimmer-probe.mjs`, `tools/session7-compare3.py`.
**Reste ouvert** : la forme des grappes (boules de 30 cm dans le modèle 3D) se lit encore « barbe à papa » de loin ;
pistes : grappes irrégulières dans `generator.js`, trame de petites fleurs à cinq pétales au lieu de ronds.

## Session 7 (16 décembre 2026) : aube continue, couronne opaque — à lire en premier

Demande : (1) le matin faisait aube → nuit → aube (passage 1 → 0 du cycle) ; (2) l'arbre paraissait transparent de
jour et au couchant (hachures des montagnes visibles dans la couronne, sous un voile rose) ; (3) perf au couchant si
peu coûteux ; (4) `Référence/` et `shots/retours-utilisateur/` hors de git.

### Étape 1 : cycle jour/nuit continu (fait)
**Cause** (vérifiée) : `weights(day)` dans `sky.js` faisait monter l'aube de 0,97 à 1 puis repartait à `night = 1` au
passage 1 → 0 ; la course du soleil (`sunCourse`) n'était pas périodique non plus (hauteur −17° à 1, −3° à 0, azimut
qui sautait) ; la nuit avait trois définitions (`weights`, `night`, `daylight`) et la lune sautait au jour 0,5.
Mesure à l'image sur l'ancien HTML (`verify.mjs cycle --html`) : saut de **55,6 niveaux** au passage 1 → 0, recul de 11.
**Correctif** : `src/scene/sunCourse.js` (nouveau, sans three.js) est la seule source :
- hauteur du soleil périodique, prolongée sous l'horizon : jour `38° × sin(πu)^1,4` (inchangé), nuit
  `−32° × sin(πu)^1,4` (−12° atteint ≈ 0,085 jour après le coucher, comme l'ancien 0,6 ; minuit vers 0,77) ; azimut
  du coucher au lever par un raccord `a u² + b u³` (vitesse égale au lever : pas de cassure) ;
- seuils en degrés (`SKY_STEPS`) : nuit 0 au-dessus de −1°, 1 sous −11,5° (milieu au crépuscule civil, −6°) ;
  aube / couchant naissent sous 14°, pleins sous 4° ; lumière du jour de −5,5° à 5,5°. Aube le matin, couchant le
  soir : la bascule tombe à midi et à minuit, où ce poids est nul. `night` (étoiles, lune, liseré), les poids et
  `daylight` en dérivent tous ;
- lune en opposition (elle monte au coucher du soleil, culmine à minuit, revient sous l'horizon le jour) ;
- lumière de la scène : passage soleil → lune par un arc de grand cercle (`slerpDir`, de 4° à −10°) au lieu de la
  somme pondérée qui basculait d'un côté à l'autre en ~1 s à l'aube (133 rad par unité de jour → 36) ; lueur
  d'horizon idem.
- Touche N (`cycles.js`) : les débuts de phase sont lus sur la hauteur (`dayAtElevation`) : aube à −11,5° en montant
  (0,944), jour à 14° (0,105), crépuscule à 14° en descendant (0,435), nuit à −8° (0,577) ; l'aube commence avant
  le 1 → 0 (`phaseIndex` gère le tour). Départ (0,2) → N → crépuscule : inchangé (`verify.mjs step6`).
**Tests** : `tests/sky-cycle.mjs` (dans `npm test`) échantillonne tout le cycle à pas de 1e-4, 1 → 0 compris : poids,
couleur du ciel (formule de la passe ciel recalculée dans 6 directions), lumière (clé, ambiance, liseré, fond, teinte,
lueur, rayons, éclat, contre-jour, voile, lune, nuit, nuages) et directions (lumière, soleil, lune, lueur). Un pas
qui dépasse la pente admise est redécoupé (×10, trois fois) : un saut reste entier dans un sous-pas (échec), une
variation continue se répartit. Pente maximale 100 par unité de jour (0,007 par image à ×1, 0,22 à ×32). Matin (de
minuit à midi) : nuit qui ne remonte pas, jour qui ne redescend pas, aube qui ne monte qu'une fois, lumière et fond
qui ne baissent pas, phases dominantes nuit → aube → jour. Ancien `sky.js` : 21 échecs ; nouveau : vert (pentes max :
poids 31,7, ciel 27,7, lumière 46,1, direction 36 rad). `node tests/verify.mjs cycle` : à l'image, caméra fixe, scène
figée, de 0,86 à 0,2 par pas de 0,002 (`shots/verify/cycle-matin.csv`) : pire pas 1,16 niveau, passage 1 → 0 0,46
(voisins 0,38 à 0,49), recul 0,43 (vers 0,196, en plein jour).

### Étape 2 : couronne opaque, z-buffer (fait)
**Cause** (vérifiée sur la vue de départ ; `shots/session7/occlusion/avant-*.png`) : trois fuites. (a) Passe d'état :
une case de fleurs au palier vide passait à la famille de derrière (≥ 15 %) : hachures de roche dans la couronne.
(b) Passe finale : le fond doux, semi-transparent (opacité = couverture locale), laissait passer ciel et montagne, et
son plancher « pas plus sombre » était pris pixel par pixel sur ce qui est derrière : en contre-jour, la silhouette
de la montagne se lisait dans la couronne. (c) L'intensité d'une case mêlait celle des fleurs et de la montagne vue
entre deux grappes : la taille des ronds changeait selon le fond.
**Correctif** (`shaders.js`, `AsciiRenderer.js` ; seuil `occlusion` 0,5 dans les options du rendu) :
- **État** : `frontCov` = couverture fleurs + bois ; au-delà de 0,5 (0,4 si la case était déjà au devant), la case ne
  peut afficher ni lumières du ciel, roche, tapis, plaine, brume, nuages (l'herbe peut être devant le tronc) ; ni la
  mémoire ni la règle « famille de derrière » ne peuvent l'y mettre. Intensité : celle des seuls fleurs et bois
  (`DOWNSAMPLE_FRAG` → `tMoment.zw`, canaux libres).
- **Halo / air** (`GLOW_SRC_FRAG`, `tAirC` bilinéaire) : `a` = case couverte (z-buffer), `b` = intérieur dense
  (couverture minimale des 3 × 3 voisines ; le canal « nuages » n'était lu nulle part).
- **Passe finale** : fond doux opaque dans les cases couvertes (couleur prise un peu plus loin là où il s'amincit :
  lue à faible couverture en 8 bits, elle tombait au noir) ; ailleurs, opacité franche (seuil adouci de la
  couverture) : un vrai trou montre l'arrière-plan sans voile. Plancher « rien de plus sombre » : sur la bande de
  bord seulement (poids lissé sur ~2 cases, 4 prises : lu tel quel il dessinait des anneaux et plaques en escalier),
  vers la matière des montagnes + leurs traits (une case de montagne vaut 1,6 × sa matière en médiane, 1,9 au 9e
  décile : facteur 0,9 + 0,3 × `uStrokeLit`) ; à l'intérieur, vers 0,5 × le ciel seul (`uInnerFloor`, lisse, sans halo
  du soleil, que la montagne soit derrière ou non). Lumière du soleil bas : ajoutée au fond avant le fond doux
  (cachée par les reliefs et par le fond doux opaque) au lieu d'un masque autour des solides, qui assombrissait le
  ciel au bord de la couronne (liseré sombre en contre-jour). Voile de brume coupé devant la couronne et le bois.
- **Contre-jour** : intérieur plus soutenu que le ciel, ronds nets, bord légèrement relevé ; plus de rose délavé ni
  de silhouette de montagne. À juger : `shots/session7/occlusion/planche-occlusion.png` (avant / après, ×2).
**Mesure** `node tests/verify.mjs occlusion [--dump]` : 6 vues (départ jour / couchant / nuit, ciel jour / couchant,
contre-jour) ; (1) 40 images avec le vent : 0 case couverte (≥ 0,5) qui affiche une famille de derrière ; (2) scène
figée, image sans reliefs ni nuages : 0 case intérieure (7 × 7 voisines couvertes : hors bande de bord, où la règle
relève exprès la couronne vers ce qui est derrière) qui change de plus de 3 niveaux (cases au glyphe changé comptées à
part : 0 à 2). Sonde `readFrontCells` (mode 5 de la sonde).
Outils : `tools/occlusion-zoom.mjs` (captures), `tools/session7-sheets.py` (planche), `tools/session7-measures.mjs`
(batterie). Fins de ligne : CRLF gardé (`shaders.js`, `AsciiRenderer.js`, `main.js`, `verify.mjs`) ; attention,
`sed -i` de Git Bash convertit en LF.

### Étape 3 : marge de perf au couchant (non faite)
La perf 1080p mesurée aujourd'hui est plafonnée à **18,3 ms** de médiane partout, y compris au calme de jour et **avec
le HTML de la fin de session 6** (18,3 / 18,4 ms, mêmes conditions, sur secteur) : la cadence du navigateur headless
ou de la machine a changé depuis le 9 décembre (16,8 ms alors). Impossible de mesurer une marge sous ce plafond ;
nouveau = ancien à 0,1 ms près. La piste (fond doux à la résolution des cases) reste à faire, à remesurer quand la
cadence de 60 i/s sera retrouvée (ou avec un minuteur GPU, `EXT_disjoint_timer_query_webgl2`).

### Vidéo de l'aube
`shots/session7/aube/aube-x8-fixe.webm` : vue de départ, caméra fixe, cycle × 8 de 0,93 (nuit) à ≈ 0,15 (jour),
6,5 s (`node tools/afk-video.mjs sakura-ascii.html <sortie> --day 0.93 --fixed 6.5 --speed 8 --seconds 0`) ;
planche `aube-planche.png`. L'enregistreur headless capture à 25 i/s, irrégulièrement.

### Mesures finales session 7 (1600×900 pour la stabilité, 1080p pour la perf ; Edge headless, UHD 630, sur secteur ;
3 passages : pire / moyenne) — `shots/session7/mesures-finales.txt`
| | jour | couchant | nuit | session 6 (j / c / n, pire / moyenne) |
|---|---|---|---|---|
| fourmillement 3×3 (≤ 6) | 6,16 / 5,49 | 5,81 / 5,47 | 7,18 / 6,67 | 6,52/5,49 · 6,81/5,81 · 7,4/6,41 |
| stricte centrée | 12,75 / 10,83 | 11,09 / 10,32 | 12,24 / 10,57 | 12,3/10,2 · 10,5/10,2 · 10,0/9,9 |
| herbe 3×3 (≤ 8) | 6,74 / 5,4 | 7,08 / 5,61 | 10,27 / 8,72 | 7,7/5,3 · 8,9/6,6 · 10,4/8,5 |
| fleurs / bois / roche 3×3 (moyenne) | 3,2 / 6,7 / 6,6 | 4,2 / **15,9** / 3,7 | 3,1 / 11,3 / 3,6 | 3,6/7,7/6,5 · 3,5/10,4/4,2 · 2,7/10,3/3,8 |
| glissement à 6 images, pire (proche, sol, plaine, lointain) | 0,47 0,42 0,48 0,70 | 0,53 0,49 0,41 0,69 | 0,56 0,49 0,40 0,71 | tous ≥ 0,39 |
| tronc à 120 images (S ≥ 0,3), pire / moyenne | **0,15** / 0,30 | 0,33 / 0,38 | **0,20** / 0,32 | 0,23/0,32 · 0,14/0,33 · 0,31/0,36 |
| traînée | 0 | 0 | 0 | 0 |
| caméra fixe : cases qui clignotent (3 passages) | 0 | 0 | 0 | 0 |
| perf 1080p, p95 (3 passages, calme et pluie max) | 18,4 | 18,5-18,6 | — | 16,8 (cadence de la machine : voir étape 3) |
| contours, bande de 2 cases (p99 ≤ 3) | **échec** 1,1-1,2 % (p99 3,1-3,5) | **échec** 2,0-2,9 % (p99 9,3-10,1) | ok | j 0,4 % ok · c 2,6 % échec |
| occlusion (6 vues × 3) | ok | ok | ok | — |
- Pulsation des ronds (jour, 3 passages) : caméra fixe |Δ| 0,002 / 0,001 px ; rotation 0,027 / 0,025 px, sauts ≥ 1 px
  0,46 / 0,40 %. `npm test`, `cycle`, `palette`, `smoke`, `step6`, `a11y`, `config`, `controls`, `afk`, `seed`,
  `seeds 6` : verts.
- **Contours de jour** : la session 6 tenait 0,4 % en donnant les cases faibles du bord à la montagne (transparence,
  désormais interdite) ; les cases restantes sont des bords devant des traits de montagne denses et clairs (une case
  de montagne y vaut plus de 1,9 × sa matière). **Couchant** : un peu mieux qu'en session 6 (2,6 % → 2,0-2,9 %, p99
  8,7 → 9-10). Aucun liseré sombre visible sur les zooms.

#### Reste ouvert (session 7)
- Contours au bord, devant des traits de montagne denses (jour 1,2 %, couchant 2-3 %) : il faudrait la lumière
  réelle des traits cachés, case par case (la passe d'état peut la calculer : `drawnLum` de la roche ; il manque un
  canal pour la passer à la passe finale).
- Bois au couchant : 15,9 en moyenne (un passage à 29) contre 10,4 ; tronc à 120 images : un passage à 0,15 de jour.
- Perf : cadence plafonnée à 18,3 ms aujourd'hui (ancien HTML compris) ; marge au couchant non mesurable.
- Non vérifié : sensation réelle sur écran (headless), DPR 1,5 / 2, autre carte graphique.

### Étape 4 : dossiers de référence hors historique (fait)
- `.gitignore` : `Référence/` et `shots/retours-utilisateur/` ; les 14 fichiers de `Référence/` déjà suivis sont
  retirés de l'index (`git rm --cached`, restés sur le disque). Ils restent dans les commits passés : les en sortir
  demanderait de réécrire l'historique (non fait, à décider par l'utilisateur).

## Session 6 (9 décembre 2026) : style « koi » (formes par famille, fond doux) — à lire en premier

Plan approuvé : `C:\Users\Franck\.claude\plans\pasted-content-id-1cf2-contexte-projet-composed-moler.md`.
Références : `Référence/images-videos-2/` (koi-*, village-*, cascade-* : idées seulement, rien de copié).
Articles lus pour les idées : rendu ASCII par la forme (vecteurs de forme, contraste directionnel) ; trame de
points à rayon variable (rayon ∝ √couverture, voisines 3 × 3, anticrénelage `fwidth`).

### Étape 0 : pic de 83 ms au couchant (fait)
- Cause mesurée (`node tools/sunset-spike.mjs --runs 3`, 1080p, page neuve, sur secteur) : la pire image est
  **exactement** la première où la passe des rayons tourne (61 / 23 / 23 ms ; les passages 2 et 3 profitent du
  cache de shaders du navigateur). Son programme n'était compilé qu'à ce moment. L'entrée dans la nuit : rien.
- Correctif : `AsciiRenderer.warmUp()` (appelé à chaque allocation des cibles) rend la passe des rayons une fois.
  Après : première image du couchant 16,6 / 17,9 / 16,6 ms. Restent des images isolées de 26 à 29 ms vers le
  jour 0,75, sans lien avec une première activation (2 passages sur 3).
- Accès de test : `__sakura.debug.raysRuns`.

### Prototype (vue de départ) : fait, en attente de l'accord de l'utilisateur avant de généraliser
**Technique** (tout est réglable dans `SHAPES`, `PAINT`, `CELL_WIDTH` du bloc de réglages, commentés) :
- **Atlas de formes** (`glyphAtlas.js`, `SHAPE_CHARS`) : caractères réservés dessinés en vectoriel à la taille de
  la case : ronds `· ∙ • ● ⬤` (`SHAPES.dot`), rond chaud `✧` (dessiné en jaune : la passe finale lit B = 0 et le
  tire vers `sunCore`), tirets `‐ – —` (`SHAPES.dash`), traits `─ ╲ │ ╱` (60° / 120° pour les diagonales, comme
  les caractères), petit trait `╵`. `SHAPES.dotRows` 2 = ronds et tirets empilés. Ils passent par le même chemin
  que les caractères (encre mesurée, rampes, hystérésis, sondes, mesures) : coût nul par image.
- **Ronds au rayon continu** (`SHAPES.sdfDots`, fleurs seulement) : distance signée dans la passe finale, diamètre
  = `mix(dot[0], dot[4], smoothstep(0,2 ; 0,9 ; I))` × pas (intensité des fleurs : 5e-95e centile 0,30-0,85 à toute
  heure, `√I` ne variait presque pas) ; au bord de la couronne le rond glisse vers le barycentre des fleurs de la
  case (`tMoment`), sans sortir de sa case (pas besoin des voisines). Zone morte de l'intensité affichée
  (`dotBand` 0,05, passe d'état) pour ne pas suivre chaque petite variation. Le palier reste la décision
  présent / vide (avec son hystérésis) ; le reflet chaud = la variante `✧` du palier le plus fort.
- **Éclat des ronds des fleurs** : × `mix(0,6 ; 1,1 ; smoothstep(0,2 ; 0,9 ; I))` (atlas et rayon continu).
- **Traits longs** (`SHAPES.longStroke` > 1) : rameaux (famille 1) et brins (2) en mode trait, segment anticrénelé
  de `longStroke` hauteurs de case, tiré des 3 × 3 cases voisines dans la passe finale ; angle de la classe ± 8°
  selon le motif ancré (`tCellExtra.z`). La sonde garde la classe : mesures inchangées.
- **Caractères choisis par la forme** (`SHAPES.byShape`, passe d'état) : écorce (1) et reliefs (4), cases de bord en
  mode rampe (écart de couverture > 0,5 entre sous-échantillons de la case et de son anneau). Vecteur = couverture
  de la famille dans les 4 quarts, contraste global et directionnel (exposant 1,6 ; `M = max(intérieur, anneau)`),
  ramené à l'encre du glyphe de la rampe, plus proche des ≤ 16 candidats (`shapeCandidates` dans `main.js`),
  maintien du précédent (`shapeKeep` 0,25). Vecteurs des glyphes mesurés sur l'atlas (4 zones rondes) ; une seule
  texture `tShapeTab` (la passe d'état était à 15 textures sur 16). Mode d'état 3 (`wasContour` exclut 3).
- **Fond doux** (`PAINT_FRAG`, `paintRT` à la résolution des sous-échantillons, 8 bits, linéaire) : famille dominante
  du sous-échantillon → `cellColor` × `PAINT.strength` × `paintAmount[famille]` (`main.js` : fleurs 0,45, bois 0,9,
  herbe 0,9, tapis 0,6, plaine 0,8 ; roche, brume, ciel, nuages 0) ; couvre le ciel selon la couverture (pétales en
  vol exclus). Lu en 4 prises bilinéaires (`PAINT.softness`). La nuit : × `PAINT.night`.
- **Cases presque carrées** : `CELL_WIDTH` (px ; 9 → 177 × 100 en 1600 × 900, 213 × 120 en 1080p), caractères centrés.
- Fins de ligne : chaque fichier garde la sienne (CRLF : `AsciiRenderer.js`, `shaders.js`, `config.js`,
  `defaults.js`, `main.js`, `verify.mjs` ; LF : les autres).

**Outils** : `tools/koi-zoom.mjs` (vue de départ, une variante : `--set 'SHAPES.sdfDots=true,CELL_WIDTH=9'`),
`tools/session6-sheets.py` (`zoom` : 5 régions 210 × 150 → ×2 au plus proche voisin, pas de case du koi ; `sheet`),
`tools/afk-video.mjs` (5 s de rotation AFK, `recordVideo`, coupe calée sur la fin de la vidéo brute, VP9 crf 12 ;
l'enregistreur headless capture à 25 i/s), `tools/make-variant.mjs` + `variant-html.mjs` (copie du HTML avec réglages
surchargés, pour `verify.mjs --html`), `tools/probe-eval.mjs`. `verify.mjs pulse` : pulsation des ronds des fleurs
(|Δ diamètre| par image, sauts ≥ 0,5 et ≥ 1 px, à caméra fixe et en rotation le long de la source suivie).
`verify.mjs slide` : encre des formes dessinées prise dans l'atlas (ramenée à l'échelle de la police par `#`).

**Variantes comparées (de jour, vue de départ, 1 passage : indicatif)** — `shots/session6/prototype/`
(captures, zooms ×2, planches `planche-*.png`, vidéos `videos/afk-*.webm`, mesures `mesures-*.txt`) :

| | A atlas 5×9 | B 2 ronds/case | C rayon continu 5×9 | D rayon continu 9×9 | DA atlas 9×9 | DL = D + traits longs | avant (s. 5) |
|---|---|---|---|---|---|---|---|
| fourmillement 3×3 (≤ 6) | 5,84 | 10,3* | **5,66** | 7,23 | 9,4* | 7,24 | 6,53 |
| stricte centrée | 9,98 | 15,0* | **8,97** | 13,9 | 16,0* | 15,2 | 14,66 |
| fleurs / herbe / roche / plaine | 2,3 / 6,4 / 6,4 / 8,5 | — | 2,6 / 5,9 / 6,6 / 9,1 | 1,0 / 4,0 / 12,9 / 25,6 | — | 0,7 / 4,0 / 13,0 / 24,5 | 4,4 / 8,6 / 4,5 / 9,1 |
| glissement proche (≥ 0,3) | 0,56 | ok | 0,57 | **0,22 échec** | **0,25 échec** | **0,22 échec** | — |
| ronds : sauts ≥ 1 px en rotation | 0,11 % | — | 0,21 % | 1,01 % | 0,59 % | — | — |
| perf 1080p pluie, p95 jour / couchant | 16,9 / 16,9 | 16,8 / 16,8 | 16,8 / 16,8 puis **33,3** | 16,8 / 16,8 | 16,8 / 16,8 | 16,8 / 16,8 | 16,8 |
(* mesuré avec le choix par la forme actif.) 0 case qui clignote à caméra fixe partout ; palette verte partout.
- **Choix par la forme** : bords plus nets (tronc en `|`, crête arrondie), mais la roche fourmille en rotation
  (19-20 contre 6,3 sans ; 15,7 avec une hystérésis de bord et un maintien × 4). **Désactivé par défaut**
  (`SHAPES.byShape`), gardé en option.
- **Rayon continu contre paliers de l'atlas** : en rotation, le continu bouge plus souvent par petits pas (|Δ| moyen
  0,018 contre 0,005 px), l'atlas saute plus rarement d'un palier entier. La zone morte (0,05) réduit la variation
  moyenne de moitié mais regroupe les pas. Hypothèse « le continu pulse moins » : non vérifiée par la mesure.
- **Traits longs** : 30 i/s au couchant en 1080p avec les cases fines, même avec la passe de résumé (`STROKE_FRAG`,
  un octet par case, boucle sautée hors des traits) ; tenus en cases 9 × 9 (passes par case allégées).
- **Cases carrées (D)** : le plus proche du koi, mais le glissement de la bande proche échoue (0,22) et roche et
  plaine fourmillent davantage (cases plus larges).
- **Choix de l'utilisateur** (après le prototype) : variante **C** (rayon continu 5 × 9, fond doux, traits courts), D, L et le choix par la
  forme gardés en options. Perf de C au couchant sous pluie : un passage à 33 ms (le budget est à la limite) : à
  remesurer sur 3 passages.

### Contours sombres (après accord) : fait
Retour utilisateur : contours noirs autour de la couronne et des pétales, surtout de jour (`videos/afk-A.webm`,
2,5 s). Règle : **aucun élément ne dessine plus sombre que ce qui est derrière lui** ; le masque du soleil ne cache
que la lumière du soleil et des rayons. Causes trouvées (toutes trois) :
1. case de bord gagnée par les fleurs (priorité) mais trop faible pour dessiner → vide, la montagne y perdait ses
   traits ; 2. chaque trait était posé sur l'encre sombre d'avant (`mix(col, ink, a) + gc`) : un rond faible sur un ciel
   clair ressortait plus sombre que le ciel ; 3. fond doux sans plancher (rose à ~16 %) ; 4. au couchant, le masque
   du soleil (halo flouté) débordait de plusieurs cases autour de la couronne ; 5. un pétale effaçait la case.
Corrections :
- **Passe d'état** : si la famille de devant dessine un palier vide, la case passe à celle des familles présentes
  (≥ 5 %) qui **dessine le plus de lumière** (`drawnLum` = encre réelle du glyphe, rangée en `tRamp.a`, × luminosité
  de la couleur de la famille `uFamLum`, teinte de l'heure comprise, × intensité) ; la famille affichée à l'image
  précédente garde 50 % d'avantage. (Comparer des positions d'encre normalisées ne voulait rien dire d'une famille à
  l'autre ; choisir la plus présente tombait sur la brume.) **Essayé et retiré** : étendre la règle aux cases de
  bord couvertes < 0,5 (`uBehindCov`, 0 par défaut) : couchant meilleur (1,4 %), mais les bords oscillaient au vent
  entre fleur et rameau ou roche (2 cases qui clignotent ; fleurs 18, bois 42 en rotation), même avec hystérésis.
- **Pétales** : la case garde sa famille de fond (palier, trait, contour) ; le pétale est codé dans `w` (glyphe =
  partie entière, intensité = fraction / 0,9 : `petalGlyphOf`, `petalI`, `petalLying`) et dessiné par-dessus, ajouté.
  `pickGlyph` reconstruit le trait ou le contour du fond (`uFamGlyphP`, `uContourP`). La mémoire suit aussi ces cases.
- **Passe finale** : `notDarker(c, derrière)` (luminosité relevée, teinte gardée) pour le fond doux et pour chaque
  trait (plus d'encre sombre visible) ; plancher du fond doux seulement devant le ciel ou le fond des montagnes (le sol
  n'est devant rien) ; près des bords (`rim` : halo flouté rapporté au masque local, ~2 cases), « derrière » compte
  aussi la lumière des traits des montagnes (≈ leur matière, × 2 au couchant : `uStrokeLit` = 1,5 × `dusk`).
  Partout ailleurs ce surplus délavait la couronne (essayé : saumon clair au couchant, rose vif de jour).
- **Masque du soleil** serré : `tAirC` (« air » par case, bilinéaire) au lieu du halo flouté.
- Crochet `debug.arbre` réparé (il visait un `tree.group` inexistant) ; `debug.petales`, `debug.grille`.
### Lune qui glisse (après accord) : fait
Cause vérifiée : `MOON_VERT` calait tout le disque au centre d'une case (`snapToCell`) : la lune avançait par sauts
d'une case. Correctif : plus de calage pour la lune (étoiles et lucioles gardent le leur) ; disque doux et halo
dessinés au pixel près dans la passe du ciel (`SKY_GLSL` : `uMoonPos`, `uMoonR`, `uMoonVis`, `uMoonGlow`, partagés
avec la scène) ; ses ronds par-dessus au rayon continu (`sdfMoon`, famille 3, même zone morte que les fleurs).
Mesure à pas fixe (`tools/moon-track.mjs`, caméra fixe, cycle × 8, barycentre de la luminosité par image) : part du
déplacement faite par sauts > 1,5 px **56 % → 3 %**, plus grand pas 4,1 → 1,5 px. Vidéos de nuit (5 s fixe, cycle × 8,
puis 5 s de rotation) : `shots/session6/lune/nuit-lune-avant.webm`, `nuit-lune-apres.webm` (l'enregistreur capture
à 25 i/s, irrégulièrement : la vidéo exagère les à-coups des deux). Caméra fixe : 0 case qui clignote, 0 / 2150 cases
de ciel vide changées (étoiles stables). Rotation de nuit : famille « ciel » 6,6 → 8,3 (la lune glisse au lieu de
sauter), total 7,29 → 7,85, bois 5,6 → 11,6 (règle du « derrière » : à reprendre).

**Mesure** `verify.mjs contours [--dump]` : scène figée avec pétales en vol, captures Playwright (la copie du canvas
WebGL était vide), avec / sans arbre ni pétales ; bande de 2 cases autour de la couronne et des pétales (cases de bord
comprises, cœur de couronne exclu), fond = ciel ou lointain (≥ 40 m) ; critère p99 de (fond − image) ≤ 3 niveaux.
`tools/contours-diag.py` entoure les cases fautives. Résultats (3 passages, `shots/session6/contours/mesures-contours.txt`) :

| | prototype | après |
|---|---|---|
| couronne jour | 3,2 % plus sombres (échec) | 0,2-0,3 % (ok) |
| pétales jour | 2,2 % (échec) | 0 % |
| couronne couchant | 3,3 % (p99 ~14) | **2,5-2,8 % (échec)** |
| nuit, pétales couchant | ok | ok |
Reste au couchant : des cases de bord de la couronne, en partie couvertes, devant les traits très éclairés de la
montagne (un rond couvre moins qu'un trait). Le liseré sombre visible, devant le ciel comme devant la montagne, a
disparu (`planche-couronne-ciel.png`, `planche-couronne-montagnes.png`). Stabilité gardée : 0 case qui clignote,
fourmillement de jour 5,62 (bois 8,8 : à surveiller). Zooms ×2 : `shots/session6/contours/planche-*.png`
(`tools/contours-zoom.mjs`).

### Généralisation (après accord) : fait — état final de la session 6
- **Toutes les vues** de `tests/compare.mjs` : `shots/session6/apres/` (39), côte à côte avec `shots/session5/apres`
  (= début de session 6) dans `shots/session6/comparaison/` (+ `00-vignettes-apres.png`) : `python -I tools/session6-compare.py`.
- **Fond doux du sol** (herbe, tapis, plaine) : intensité ramenée vers 0,45 (× 0,35 de contraste) dans `PAINT_FRAG` :
  plus de stries rayonnantes autour de l'arbre dans la vue plongeante.
- **Fourmillement** : hystérésis de l'herbe × 1,4 (`hystK`, `main.js`) ; famille de derrière ≥ 15 % de la case ; zone
  morte de la lune × 1,6. **Essayé et retiré** : plaine à 3 paliers + hystérésis × 1,5 et brume dédoublonnée
  (la plaine collait : glissement 0,22 au couchant, 0,295 la nuit, plaine 53 au couchant) ; rameau derrière les
  fleurs à 35 % (un passage : pas concluant). Un passage seul ne permet pas de conclure (herbe de nuit 7 → 13,8
  entre deux passages sans changement qui la touche).
- `verify.mjs config` : ligne `PETAL_GLYPHS` de référence mise à jour (formes dessinées).

#### Mesures finales (1600×900 pour la stabilité, 1080p pour la perf ; Edge headless, UHD 630, sur secteur ;
3 passages : pire / moyenne) — `shots/session6/mesures-finales.txt`
| | jour | couchant | nuit | session 5 (j / c / n, pire) |
|---|---|---|---|---|
| fourmillement 3×3 (≤ 6) | **6,52 / 5,49** | **6,81 / 5,81** | **7,4 / 6,41** | 9,7 / 7,2 / 8,9 |
| stricte centrée (critère de l'utilisateur) | **12,3 / 10,2** | **10,5 / 10,2** | **10,0 / 9,9** | 15,2 / 13,9 / 11,3 |
| herbe 3×3 (≤ 8) | 7,7 / 5,3 | 8,9 / 6,6 | 10,4 / 8,5 | 8,8 / 17,5 / 16,3 |
| plaine 3×3 | 8,1 / 8,0 | 16,8 / 15,5 | 18,7 / 16,9 | 10,1 / 27,4 / 19,8 |
| fleurs / bois / roche 3×3 (moyenne) | 3,6 / 7,7 / 6,5 | 3,5 / 10,4 / 4,2 | 2,7 / 10,3 / 3,8 | — |
| glissement à 6 images, pire (proche, sol, plaine, lointain) | 0,44 0,41 0,46 0,67 | 0,57 0,47 0,39 0,71 | 0,57 0,50 0,43 0,68 | plaine couchant 0,275 |
| tronc à 2 s (S ≥ 0,3) | 0,23 / 0,32 | **0,14** / 0,33 | 0,31 / 0,36 | 0,23 / 0,25 / 0,21 |
| traînée | 0 | 0 | 0 | 0 |
| caméra fixe : cases qui clignotent (3 passages) | 0 | 0 | 0 | 0 |
| perf 1080p pluie max, p95 (3 passages) | 16,8 / 16,8 / 16,8 | 16,8 / 17,1 / 16,8 | — | 16,8 |
| perf 1080p au calme, p95 | 16,8 × 3 | 16,8 / **33,2** / 16,8 | — | 16,8 |
| contours : bande de 2 cases (p99 ≤ 3) | ok (0,4 %) | **échec** (couronne 2,6 %, p99 8,7) ; pétales ok | ok | — |
- Pulsation des ronds (3 passages, jour) : caméra fixe |Δ| 0,001 px ; rotation |Δ| 0,026 / 0,022 px, sauts ≥ 1 px
  0,43 / 0,33 %. Palette verte (jour, nuit). Pic du couchant : première image des rayons 18,0 / 17,0 / 19,9 ms
  (au lieu de 61 / 23 / 23), pire image 19 à 22 ms ailleurs. `npm test`, `smoke`, `a11y`, `config`, `controls`,
  `afk`, `seed`, `seeds 6` : verts.

#### Reste ouvert (session 6)
- **Perf au couchant** : le budget GPU est à la limite en 1080p sur l'UHD 630 (un passage au calme à p95 33 ms ; sous
  pluie, 3 passages tenus). Pistes : fond doux à la résolution des cases, moins de prises dans la passe finale.
- **Contours au couchant** : 2,5-2,8 % des cases de la bande (bords de couronne en partie couverts devant les traits
  très éclairés des montagnes) ; la règle étendue aux bords (< 0,5) faisait osciller les bords au vent.
- **Bois** : 7,7 à 10,4 en moyenne (règle du « derrière » : rameaux dans les trous de la couronne) ; **roche de jour**
  6,5 (seuil 5) ; **tronc à 2 s au couchant** : un passage à 0,14.
- **Contre-jour** : les lobes de la couronne devant le ciel très clair deviennent rose pâle (plancher de luminosité) :
  sans liseré sombre, mais moins contrastés. À juger par l'utilisateur.
- Non vérifié : écran à DPR 1,5 ou 2 (formes dessinées à la taille de l'atlas : devraient suivre), autre carte
  graphique, sensation réelle (vidéos headless à 25 i/s seulement).

## Session 5 (8 décembre 2026) : texture qui glisse, ciel sans découpe

Plan approuvé : `C:\Users\Franck\.claude\plans\pasted-content-id-e988-contexte-projet-linear-dawn.md`.
Retours utilisateur (`shots/retours-utilisateur/`) : (1) « vitre de douche » : en rotation, la plaine, des plaques de
la couronne et le tronc gardent les mêmes caractères à l'écran ; (2) rectangle sombre derrière chaque case de la
couronne sur le ciel de jour ; (3) tapis au couchant au-dessus de son seuil.

### Cause de la vitre de douche (mesurée)
Toute la mémoire d'une image à l'autre (débruitage, hystérésis de palier, maintien de famille, variantes, traits,
contour) était lue **à la même case de l'écran**. Une texture peu contrastée qui défile ne sortait jamais de la bande
d'hystérésis : elle restait collée à l'écran, et la mesure d'allers-retours case par case le récompensait.
Glissement S par bande (jour, `verify.mjs slide --stab`) en coupant un stabilisateur à la fois :

| coupé | plaine | sol | couronne | tronc | allers-retours écran |
|---|---|---|---|---|---|
| rien (avant) | −0,43 | −0,23 | 0,14 | −0,04 | 2,7 |
| débruitage | −0,40 | −0,17 | 0,17 | 0,01 | 3,5 |
| hystérésis de palier | −0,05 | 0,20 | 0,38 | 0,09 | 46,9 |
| maintien de famille | −0,42 | −0,23 | 0,23 | 0,13 | 5,1 |
| variante, trait, contour | −0,35 | −0,15 | 0,16 | −0,01 | 24,7 |
| tout | 0,00 | 0,26 | 0,41 | 0,21 | 162 |

L'hystérésis de palier colle le plus, et la couper fait fourmiller. Même sans aucune mémoire, la plaine restait à 0 :
le bruit du sol, choisi à l'échelle de la **largeur** d'une case au sol, fait moins d'une case de haut en vue rasante
et crépite (2 sous-échantillons par case).

### Fait (commit « session 5, étape 2 »)
- **Mémoire qui suit la scène** (`STATE_FRAG`) : profondeur de la famille dominante de la case (`cellDepth`, même
  empreinte que la moyenne par case, bordure comprise) → position `p` dans l'image précédente (`reproject`, matrices
  courante et précédente). Champ de décalage sous-case φ (4e sortie d'état, `oState3`), **lisse** : interpolé en `p`,
  source unique `q = arrondi(p − φ)` ; toute une région se décale d'un nombre entier de cases au même moment, et un
  mouvement lent avance quand même. Tous les « précédent » (débruitage, palier, famille, variante, trait, contour) sont
  lus à `q`.
- **Rejet de l'historique** : lien gardé seulement si la famille de `q` est présente dans la case (dominante, ou
  ≥ 70 % de la meilleure, ou fleurs > 10 %) **et** si la profondeur mémorisée tombe dans la plage des profondeurs de
  cette famille dans la case (vue de la caméra précédente) ± 20 % (`linkTol`). Sinon décision neuve, sans maintien.
- **Jamais de glyphe sans contenu** : couverture de la famille < 0,02 → case vide (sinon l'hystérésis gardait un
  palier de fleurs sur une case vide : « traînée »).
- Forces : `HYSTERESIS` 0,2 → 0,35 (réglage lisible), débruitage 0,45 → 0,3, hystérésis de variante 0,8 → 1,2, de
  trait × 2 (`AsciiRenderer` : `varKeep`, `lineHystK`, `linkTol`, `famKeep`, `flowerKeep`, `contourHyst`).
  Renforcer la mémoire ne colle plus : plaine 0,40 → 0,52 en passant de 0,2 à 0,35.
- **Sol** (`ground.js`, `cellNoiseR`) : semis, herbe rase, pointes et variantes en bruit étiré le long du rayon issu
  de l'arbre (× 1,5 → 4,5), ancré dans le monde, comme la plaine.
- Essayés et retirés : source choisie case par case au plus près (champ φ qui diverge entre voisines : suites de
  glyphes de longueur ±1, bords qui grouillent) ; source choisie par concordance d'état (retard, la plaine recolle :
  0,51 → 0,27) ; mémoire de trait chez la case voisine (traits qui s'étalent : tronc 3,8 → 15).
- **Mesures** (`verify.mjs slide`, alias `stability-afk`) : glissement par bande de profondeur (proche < 12 m, sol
  12-22, plaine 22-40, lointain ≥ 40, couronne, tronc ; seulement les cases dont le mouvement attendu ≥ 2 cases, seuil
  S ≥ 0,3 sur ≥ 1000 cases informatives) ; allers-retours **sur trajectoire** (indépendants du shader : profondeur +
  matrices, A→B→A compté si B n'existe pas dans le 3×3 de la case à l'image t), seuils inchangés (6 ; tapis 8, roche 5,
  herbe 8), par seconde **simulée** (60 images) ; traînée (0 case de fleurs sans fleur) ; pour information,
  allers-retours case d'écran par case d'écran (session 4) et le long de la source choisie par le rendu.
  `--stab '{…}'` force la stabilisation (diagnostic, tous les modes), `--calm` coupe la brise.
- `tools/rotation-diff.mjs` : deux images à 0,1 s d'écart en rotation (AFK à pas fixe, souris réelle), différence
  amplifiée. `shots/session5/diff-avant/`, `diff-apres/`. Accès de test : `__sakura.nextFrame()`, `camMatrices()`,
  `readDepthCells()`, `readCoverCells()` (couverture brute + source de la mémoire), `debug.stab()`.

### Mesures étape 2 (1600×900, Edge headless, UHD 630, sur secteur)
| | jour | couchant | nuit |
|---|---|---|---|
| glissement plaine avant → après | −0,43 → 0,51 | −0,68 → 0,33 | −0,76 → 0,21 (échec) |
| glissement sol avant → après | −0,23 → 0,44 | −0,52 → 0,41 | −0,54 → 0,44 |
| allers-retours sur trajectoire avant → après (seuil 6) | 9,0 → 6,7 | — → 5,0 | 4,5 → 5,5 à 9,7 selon le passage |
| dont herbe (seuil 8) | 15,6 → 8,7 | — → 10,9 | 16,0 → 13 à 17 |
| allers-retours case par case (info ; la texture passe vraiment) | 2,7 → 88 | 2,6 → 79 | 3,1 → 57 |
| caméra fixe : cases qui clignotent | 0 | 0 | 0 (3 passages) |
| traînée | 0 | 0 | 0 |
| tapis (seuil 8) | 0,8 | 0,3 | 4,8 |

### Point d'arrêt (pause demandée) : reprendre ici
Fait : étapes 0, 1, 2 du plan. Pas commencé : étape 3 (ciel), 4 (tapis : déjà 0,3 au couchant, à reconfirmer),
5 (perf 1080p sous pluie sur secteur, tous les modes, captures `compare.mjs`).
**Étape 3, cause du contour sombre** : `COMPOSITE_FRAG` fait `col = mix(behind, sky.rgb, skyVis)`, avec `behind` = `uBg`
sombre et `skyVis` tiré d'un masque solide à la résolution des cases. À faire, dans l'ordre :
1. `sky.js` `SKY_GLSL` : séparer le cœur et les halos du soleil bas (`uSunCore`) dans une variable globale `skyLight`
   (`compress(base + soleil) − compress(base)`) ; `DEFAULT_SKY_GLSL` : `skyLight = 0` ; `skyFrag` : 2e sortie, `skyRT`
   `count: 2`.
2. Fond des montagnes (correction utilisateur) : passe « arrière-plan ». Les maillages de `landscape.js` (group, l. ~225)
   activent un calque dédié ; `ascii.setBackdrop(layer, material)` : caméra limitée à ce calque, `scene.overrideMaterial`,
   cible à la résolution des sous-échantillons en filtrage linéaire ; rgb = mélange `uBg` → teinte `rock`/`rockFar`
   (≈ 0,2-0,3), a = couverture × (1 − 0,6 × lointain). Elle ne voit ni la couronne ni le tronc : pas de trou autour de
   la couronne posée devant une montagne.
3. Composition : `col = mix(sky.rgb, bd.rgb, bd.a)` partout, voile sans masque ; lumière du soleil et rayons × (1 − bd.a)
   × (1 − masque doux des solides proches `glow.a`) ; étincelle des pétales idem ; liseré et éblouissement inchangés.
4. Réglage `SKY.mountainBackdrop` (config + défauts) ; capture de jour, les deux versions côte à côte
   (`shots/session5/montagnes-matiere-vs-ciel.png`) ; zoom du bord de couronne jour (0,35, face au soleil) et couchant.
**Ouvert sur la stabilité** : herbe sur trajectoire au-dessus de 8 (déjà au-dessus avant : 15,6 / 16) ; plaine de
nuit (glissement 0,21, des points épars clignotent au seuil du premier palier) ; couronne de nuit variable selon les
passages (2 à 16). Pistes : intensité de la plaine de nuit hors du seuil du 1er palier, brins proches (`grass.js`).

### Reprise (9 décembre 2026) — étape 3 faite (commit « session 5, étape 3 »)
- **Ciel** (`sky.js`) : la lumière du soleil bas (cœur + halos, `uSunCore`) sort à part dans `skyLight`
  (`compress(ciel + soleil) − compress(ciel)`, la somme redonne le ciel d'avant) ; `skyFrag` a une 2e sortie,
  `skyRT` `count: 2`. `DEFAULT_SKY_GLSL` déclare `skyLight = 0`.
- **Arrière-plan** (`AsciiRenderer.setBackdrop(layer, force)`) : les objets du calque 2 sont rendus seuls dans une
  cible 2× la résolution des cases, **MSAA 4**, filtrage linéaire (bords doux, aucune grille). `landscape.js` y met
  un 2e maillage (même géométrie) avec la matière : `rock → rockFar` × teinte, mêlée à la brume (0,3 → 0,7 au
  loin) × 0,3 × lumière du ciel ; opacité 1 → 0,7 au loin (le ciel transparaît). Il ne voit ni la couronne ni le
  tronc : derrière la couronne posée devant une montagne, le fond continue.
- **Composition** : `col = ciel × (1 − a) + fond` partout ; plus de `mix(behind, ciel, masque par case)`. Voile de
  brume sans masque. Seules la lumière du soleil (`skyLight`) et les rayons sont cachés : × (1 − masque doux des
  solides proches = `smoothstep(0,03 ; 0,45 ; glow.a)` flouté avec le halo) × (1 − couverture des reliefs).
- **Encre** : le trait d'un glyphe solide est opaque et garde sa couleur d'avant (encre posée sur le fond sombre
  `uBg` + lueur d'horizon) ; entre les traits, le ciel. Étoiles, nuages et pétales en vol restent ajoutés au ciel.
  Sans cela, un glyphe rose ajouté à un ciel gris clair délave.
- Réglage `SKY.mountainBackdrop` (1 ; 0 = traits des montagnes posés sur le ciel, la couverture des reliefs cache
  toujours le soleil). Les deux côte à côte : `shots/session5/montagnes-matiere-vs-ciel.png` (choix à toi).
  Accès de test `__sakura.debug.fond(v)`. Zooms du bord : `node tools/crown-edge-zoom.mjs <html> <dossier>`.

### Reprise (9 décembre 2026) — plaine de nuit, mesures fiabilisées, validation (commit « session 5, final »)
- **Plaine de nuit** (`ground.js`) : son intensité tombait entre 0,05 et 0,27, juste sous le seuil vide | point
  (0,274, `tools/plain-intensity.mjs`). La nuit (`uSkyLight` 0,85 → 0,6), elle devient bimodale : point franc
  (0,42, milieu du 1er palier) là où le motif ancré `pn` > 0,62 (bord net), sinon 0,05. Glissement plaine de nuit
  pire 0,015 → 0,31, moyenne 0,12 → 0,35. **Essayé à toute heure et retiré** : pire (plaine jour 8,3 → 14,5,
  couchant 19 → 25,7) ; les cases au bord du motif moyennent point et vide et retombent près du seuil.
- **Liens** (`tools/link-breaks.mjs`) : ~1 % des cases par image prennent une décision neuve (toutes familles). Le
  fourmillement restant ne vient donc pas des décisions au seuil, mais surtout de l'écart entre le transport par
  cases entières (rendu) et le suivi continu (mesure), fort là où la profondeur varie vite dans une case (« proche »).
- **Mesures** (`verify.mjs slide`) : `--runs n` (pire et moyenne), glissement à long intervalle `--long` (120 images
  = 2 s ; le tronc n'avance que de 2-3 cases en 1 s : 2 à 7 cases en 2 s), critère S ≥ 0,3 pour le tronc seulement
  (les bandes du sol ont des fondus liés à la distance à la caméra, qui restent à l'écran par construction : S
  négatif à 2 s pour la plaine, même sans mémoire). Fourmillement en trois chiffres, plus un quatrième :
  trajectoire 3×3 (critère), trajectoire stricte (B absent de la case suivie, aucune exclusion), stricte centrée
  (seulement les points à moins de 0,3 case du centre aux trois images : sans ambiguïté d'arrondi), case d'écran.
- Accès de test : `__sakura.readIntensityCells()`, `rampLevels()` (sonde `uMode 4`).

#### Mesures finales (1600×900, Edge headless, UHD 630, sur secteur ; 3 passages : pire / moyenne)
| | jour | couchant | nuit |
|---|---|---|---|
| fourmillement trajectoire 3×3 (critère ≤ 6) | **9,7 / 7,3** | **7,2 / 6,3** | **8,9 / 6,2** |
| trajectoire stricte (information) | 359 / 352 | 358 / 336 | 312 / 298 |
| stricte centrée (information) | 15,2 / 14,1 | 13,9 / 11,4 | 11,3 / 10,9 |
| case d'écran (information) | 87 / 86 | 92 / 86 | 77 / 72 |
| herbe 3×3 (≤ 8) | **8,8 / 8,2** | **17,5 / 13,8** | **16,3 / 15,1** |
| plaine 3×3 (pas de seuil propre) | 10,1 / 8,9 | 27,4 / 22,0 | 19,8 / 16,1 |
| fleurs 3×3 | 22,3 / 9,5 | 9,0 / 6,7 | 15,0 / 6,5 |
| glissement à 6 images, pire (proche, sol, plaine, lointain) | 0,44 0,42 0,46 0,71 | 0,41 0,47 **0,275** 0,71 | 0,38 0,44 0,31 0,70 |
| tronc à 2 s (S ≥ 0,3) | **0,23 / 0,31** | **0,25 / 0,33** | **0,21 / 0,31** |
| traînée | 0 | 0 | 0 |
Référence **sans aucune stabilisation** (`--stab` tout coupé, 2 passages) : 3×3 jour 36,5, nuit 30,9 ; stricte
centrée 159 / 120 ; tronc à 2 s 0,31 (pire 0,27) jour, 0,38 (pire 0,35) nuit. Le tronc à 2 s n'atteint donc pas
0,3 au pire même sans mémoire (renouvellement réel : contre-jour et orientation des traits changent avec l'angle) ;
avec la stabilisation, la part « non décalée » reste basse (0,04 à 0,15) : pas de collage visible de jour, un léger
écart la nuit (0,31 contre 0,38). Le seuil 0,3 à 2 s n'est **pas** atteint et n'a pas été baissé.
L'étape 2 annonçait 6,7 de jour sur un seul passage : avec 3 passages, le critère 3×3 ≤ 6 n'est tenu ni avant ni
après ces changements (étape 2, nuit : 6,44 / 5,81). Le chiffre strict brut est dominé par l'arrondi du suivi
(un point qui avance d'une fraction de case tombe tantôt dans une case, tantôt dans sa voisine) ; le critère 3×3,
lui, peut masquer un vrai clignotement de semis (B = vide ou « . » presque toujours voisin). La stricte centrée
borne le vrai clignotement : ~11-14 pour 1000 cases encrées par seconde, contre 120-160 sans stabilisation.
Caméra fixe (`stability`) : 0 case qui clignote, jour, couchant, nuit. **Perf 1080p sous pluie max, sur secteur** :
p95 16,8 ms jour et couchant (un pic isolé à 83 ms au couchant). `npm test`, `smoke`, `stability`, `palette`, `a11y`,
`config`, `controls`, `afk`, `seed`, `seeds` : verts.
Captures : `shots/session5/avant|apres` + `comparaison/` (planches, `python -I tools/session5-sheets.py`) ;
cartes de différence `diff-avant`, `diff-apres` (étape 2), `diff-etape3`, côte à côte `diff-comparaison.png`.

#### Reste ouvert (session 5)
- Fourmillement : herbe (bande « proche » < 12 m : brins de `grass.js`, 17 à 75 pour 1000) et plaine au couchant.
  Piste : profondeur de la case plus fidèle au contenu affiché pour les brins proches (la famille dominante mêle
  brin et sol), ou tolérance de suivi à 5×5 pour le proche qui avance de plus d'une case par image.
- Glissement de la plaine au couchant : 0,275 au pire (0,33 en un passage à l'étape 2).
- Choix laissés à l'utilisateur : `SKY.mountainBackdrop` (matière ou ciel), couleur du tronc (session 4).

## Session 4, phase 2 (8 décembre 2026) : terminée

Plan approuvé : `C:\Users\Franck\.claude\plans\pasted-content-id-aa99-contexte-projet-woolly-llama.md` (étapes 0 à 9).
Demandes : A points ouverts, B tronc plus foncé (deux variantes montrées, le choix reste à l'utilisateur),
C soleil diffus le jour (visible depuis la vue de départ), D couchant plus magique (nuages **en caractères**),
E logo en icône d'onglet. Ces notes sont mises à jour à chaque commit d'étape.

### Fait (commit « phase 2, étape 1 »)
- **Mesures** (`tests/verify.mjs`) :
  - `stability` : critère de clignotement remplacé. L'ancien comptait toute case qui change ≥ 8 fois en 2,5 s ; le
    diagnostic a montré que la « case qui clignote » était une case de la couronne qui passe lentement de glyphe en
    glyphe au vent (segments de 6 à 20 images, aucun retour rapide). Nouveau critère : 3 retours rapides A→B→A
    (B tenu 1 ou 2 images) en 2,5 s ; l'ancien compte reste affiché pour info. Mesuré aussi au couchant et la nuit ;
    le « ciel vide » ignore les étoiles (3) et les nuages (8), qui scintillent ou dérivent exprès.
  - `stability-afk [jour,couchant,nuit]` (nouveau) : `afkMeasure` repris de `tools/finesse-shots.mjs`, avec un **pas de
    rotation fixe par image** (`__sakura.afkFixedDt = 1/60`) : la lecture GPU ralentit la mesure à ~35 i/s, la caméra
    sautait ~1,7 case par image au lieu de ~1 en vrai. Les points isolés qui glissent (étoiles calées sur la grille :
    vide → point → vide en une image) sont comptés à part. Mesure (a) : bande lointaine vs image précédente décalée.
    Seuils : total ≤ 6, tapis ≤ 8, roche ≤ 5.
  - `perf` : p95 ≤ 17,5 ms en 1080p, au calme et sous pluie max, de jour et au couchant (rayons actifs).
  - `palette` (nouveau) : p90 de la luminance du décor < p50 des fleurs (jour, nuit), couchant pour info.
- `tests/compare.mjs` : vues 12 (soleil du jour aux jours 0,15/0,25/0,35/0,42 + face au soleil), 13 (couchant
  0,46/0,50/0,52/0,545 + contre-jour), 14 (aube). `tools/iter-shots.mjs` : captures rapides + grille en texte (`.txt`).
- **E logo** : `assets/favicon-32/64/180.png` en data URI via le gabarit (`@@ICON_32@@`…) et `build.mjs`
  (contrôle signature PNG + dimensions IHDR ; `rel="icon"` 32 et 64, `apple-touch-icon` 180). HTML : 778 Ko.
- **Moteur** (`src/ascii/`) : 12 familles (`CATS` 12, 6e sortie de scène `asciiCat3`, `asciiOutX3`) ; masque
  « solide » dans `oState2.w` ; passe « air » (2e sortie du halo : solide, solide × aérien, nuages) ; **passe ciel**
  (fonction `skyColor(dir)` fournie par la scène, 2× la résolution des cases, `setSky`) ; **rayons** (`RAYS_FRAG`, 32 pas,
  `setRays`) ; passe finale : ciel masqué par les solides, fond sombre derrière eux, voile de brume (`setVeil`),
  rayons, éblouissement / contre-jour / pétales qui s'allument (`setSunLight`), ombres teintées (`setTintShadow`),
  brume prise dans le ciel (`hazeNow`) ; débruitage temporel des petites variations (`uDenoise` 0,45) ; hystérésis par
  famille (`hystK`, tapis × 2).
- **Étoiles, lucioles, lune calées sur la grille** (`snapToCell`, `sky.js`) : plus aucun fourmillement en rotation.
  Étoiles plafonnées aux paliers légers. Lune : variantes tirées des mers.
- **Tapis** (`ground.js`) : bruit à l'échelle de l'empreinte d'une case dans sa plus grande dimension (dérivées),
  présence en fondu, intensité portée par la densité d'ensemble.
- **Reliefs** (`landscape.js`, réécrit) : bandes de terrain polaires (360 × 18), ravines et contreforts, normales
  CPU, éclairage, hachures le long de la pente, crête par élévation angulaire. **Réglage visuel pas fini** (rangées
  de `: ;` et de `'` encore visibles).
- **Ciel** (`sky.js`, réécrit) : nouvelle course du soleil (`SUN`, `sunCourse`) : lever derrière la caméra à droite,
  culmination 50° à ~80° à gauche de la vue de départ, coucher à 22° à gauche (dans le champ) ; voile du jour,
  dégradé du couchant, soleil bas surexposé (hautes lumières compressées), nuages en caractères (dôme, famille 8,
  grain en azimut/hauteur à l'échelle d'une case), option nuages en pixels (`SKY.cloudsAsText: false`).
- Réglages ajoutés en tête : `SKY { sun, sunset, rays, clouds, cloudsAsText }`, `RAMP_CLOUD`, couleurs `sunDay`,
  `sunCore`, `sunsetLow/Mid/High`, `sunsetCloud`, `cloud`, `backlight`, `shadowDusk` ; `RAMP` sans lettres ;
  `RAMP_HAZE` sans tirets. `loadConfig` accepte les booléens.

### Fait (commit « phase 2, étape 2 »)
- **Coupure** : le PC s'est éteint (batterie). Sur batterie (économiseur), Edge est bridé à 30 i/s : toute mesure
  de perf est fausse hors secteur (le prototype aussi tombait à 33 ms). Sur secteur : 60 i/s partout.
- **Reliefs** : tout le corps en traits le long de la ligne de plus grande pente (`/` `\` `|`), éclat réglé par la
  lumière, rien sur le plat. Les hachures en bandes (période 2,5 puis 4,5 colonnes) fourmillaient en rotation
  (roche 317 à 884) : un bord de bande tombe en plein milieu de case et bascule trait/non-trait. Abandonnées.
- **Herbe** (`grass.js`, branchée) : touffes serrées de brins (largeur projetée ≥ 1 sous-échantillon), effacées
  entre 11 et 16,5 m **de la caméra** (au-delà, un brin d'une case hésite entre trait et herbe rase) ; plus rases
  sous la couronne (`uCrown`) ; seuil de trait de la famille herbe × 0,45 (`lineMinK`). Le sol : touffes au sol
  supprimées, semis lointain dès 12 m (`nearW` 12 → 22). À revoir : rangées de `'` du semis entre 12 et 22 m.
- **Soleil du jour** : culmination 38°, balayage d'azimut plus rapide vers la gauche de la vue de départ
  (`f = 1 − (1−s)^2,2`), voile concentré côté soleil (lobes ≈ 90°, 30°, 13°), `sunDay` `#ffe6c0`.
  Mesure (haut du ciel, tiers gauche / droit, vue de départ) : 0,15 → 27/26 ; 0,20 → 32/27 ; 0,25 → 39/29 ;
  0,35 → 63/37. Perceptible de 0,2 au couchant ; le matin le soleil est derrière la caméra.
- **Tronc** : brun-gris par défaut à titre provisoire (`#6e6761 / #4a4541 / #9c9288`, `lightAmount` bois 0,3) ;
  gris acier foncé en commentaire dans le bloc de réglages ; `tools/trunk-variants.mjs` + `tools/trunk-sheet.py`.
- **Fleurs** : transmission en contre-jour (`blossoms.js`, `trans`).
- **Nuages** : grain de présence à ~2,2 cases et variantes à ~3 cases (azimut/hauteur) : ils ne crépitent plus.
- **Tapis** : intensité du tapis dès qu'il pèse dans la case (plus de case de tapis vide).
- **Stabilité à caméra fixe** : choix de famille plus collant (70 % au lieu de 80 %, et une case de fleurs le reste
  tant qu'elle garde 10 % de fleur) ; hystérésis de couverture des traits 0,12 → 0,2. Résultat : 0 case qui
  clignote, jour/couchant/nuit, sur deux passages.
- **Mesure AFK** : seuil par famille seulement si la famille occupe ≥ 50 cases en moyenne (comme `finesse-shots`) ;
  le nombre de cases est affiché. Une mesure « compensée du mouvement » (calage par blocs) a été essayée et retirée :
  sur les aplats réguliers elle se trompe de décalage et gonfle même le prototype (10,8 contre 3,0).
- `tests/verify.mjs --html f` : teste une copie (on peut reconstruire pendant une mesure).

### Fait (commit « phase 2, étape 3 » : couchant)
- **Soleil bas** : cœur ramené à 0,36 (il saturait en grande tache blanche) : une lueur dorée qui déborde des crêtes.
- **Rayons** (`RAYS_FRAG`, passe finale) : le découpage par les reliefs seul ne donne rien devant une colline lisse ;
  ajout d'un éventail fixé autour de la direction du soleil (angle autour de son axe, monde : stable en rotation),
  doux (0,35 → 1), loin du cœur, dans le ciel et un peu dans la brume, jamais devant le relief ; force surtout quand
  le soleil passe derrière les crêtes et juste après (`behind`, ≈ 0,075 × `backlight`). Un premier réglage, trop
  fort, faisait un éclat de dessin animé.
- **Contre-jour** : alpha du halo flouté = solides proches seulement (`solid × (1 − 0,85 aérien)`) : la couronne
  s'ourle d'or aussi devant les montagnes brumeuses ; liseré × 2,3, `backlight` × 1,15.
- **Semis lointain** : seuil de présence relevé (0,5 → 0,64) et variantes `, .` / `' `` ` à ~3 cases
  (`RAMP_GRASS`) : plus d'aplat de `'` en rangées entre 12 et 22 m.

### Fait (commit final de la phase 2)
- Correctif : colonne noire (NaN) au point anti-solaire, visible à l'aube : `pow()` d'une base arrondie sous zéro ;
  toutes les bases bornées (`sky.js`, `shaders.js`, `blossoms.js`).
- Aube : dégradé du couchant à 45 % (le soleil se lève derrière la vue de départ) : mauve sourd au lieu de brun.
- `smoke` contrôle les icônes (32, 64, 180 lisibles, en data URI). `tools/perf-probe.mjs` : mesure sous pluie
  (non plafonnée, mais Edge sans vsync bride vers 50 i/s pour toutes les versions : pas une mesure de marge).
- Captures : `shots/session4/avant`, `prototype-compare`, `apres` (39 vues `compare.mjs`), planches
  `comparaison/` (`python -I tools/compare-sheets.py`), `tronc-variantes.png`, `13-nuages-caracteres-vs-pixels.png`,
  `15-icones-integrees.png`.

### Mesures finales (Edge headless, UHD 630, sur secteur ; 1080p pour la perf, 1600×900 pour la stabilité)
| | jour | couchant | nuit |
|---|---|---|---|
| perf : rAF p95 au calme / pluie max (~2 400 pétales) | 16,8 / 16,8 ms | 16,8 / 16,8 ms | — |
| caméra fixe : cases qui clignotent | 0 | 0 | 0 |
| rotation AFK : allers-retours pondérés / 1000 cases (seuil 6 ; prototype jour 3,0 à pas fixe) | 2,74 | 3,79 | 3,64 |
| dont roche / herbe / tapis | 3,7 / 3,6 / 0,2 | 3,2 / 2,5 / **10,2** (55 cases) | 2,9 / 1,9 / 12 (38 cases) |
| bande lointaine (≠ image précédente décalée) | 2,3 % | 2,1 % | 2,4 % |
| palette : p90 décor max / p50 fleurs | 120 / 160 | 95 / 163 (info) | 78 / 152 |
Soleil du jour (haut du ciel, tiers gauche / droit, vue de départ) : 0,15 → 27/26 ; 0,20 → 32/27 ; 0,25 → 39/29 ;
0,35 → 63/37. Tous les modes de `verify.mjs` et `npm test` verts, sauf le tapis au couchant (ci-dessus).

## Session 4 (7 décembre 2026) : refonte du rendu ASCII, avancement au point d'arrêt

**État : phase 1 (prototype) terminée, en attente du choix de la finesse par défaut.** La phase 2
(généralisation à toute la scène) peut repartir d'une session neuve à partir de cette section.
Le dépôt git local (sans remote) existe depuis cette session : commit `35ae5d1` = état avant la refonte.

### Fait (prototype réglé sur la vue de départ, jour et nuit)
- **Contrat à 5 sorties** (`src/ascii/asciiMaterial.js`) : la 5e, `asciiExtra(dirÉcran, forceTrait, motif, aérien)`,
  se règle avant `asciiOut*()` (zéro par défaut : ciel, étoiles, pétales inchangés).
- **Atlas** (`glyphAtlas.js`) : police en gras (`FONT_WEIGHT`), **encre mesurée** de chaque glyphe. Les rampes sont
  rangées automatiquement par encre ; la position d'un palier = `0,6 × √(encre/encre max) + 0,4 × pas régulier`
  (`inkGamma`, `inkMix` dans `AsciiRenderer`). Le palier se choisit par l'intensité la plus proche de cette position :
  **les scènes se calibrent en intensité, plus en nombre de paliers** (`BODY` du paysage supprimé).
- **Passe d'état** (`shaders.js`) : hystérésis en unités d'encre (`max(HYSTERESIS × écart, 0,03)`) ; trait orienté par
  famille (`WOOD_GLYPHS`, `GRASS_GLYPHS`, `RIDGE_GLYPHS`, ordre `[-, \, |, /]`), avec hystérésis de bascule et de classe
  d'angle ; contour de la couronne (`CROWN_CONTOUR`, 8 côtés) **seulement sur la silhouette extérieure** (contre le
  ciel) ; variante de glyphe tirée du **motif ancré dans la scène** (plus de `cellHash` d'écran, sauf pétales posés) ;
  perspective aérienne : `I → mix(I, 0,16, 0,4 × aérien)` et couleur → `uHaze`.
- **Moyenne par case** : 6 sorties (dont barycentre de la couverture des fleurs et de la couverture totale).
- **Couleurs** : 3 teintes par famille (ombre/ton → lumière), tons continus, brume qui suit le cycle (`setHaze`).
- **Halo** : source + flou H/V à pas en cases calculé pour garder le rayon de la grille 12 px (`GLOW_REF_CELL`).
- **Familles** : 0 fleurs, 1 bois, 2 herbe proche, 3 ciel, **4 roche**, 5 tapis, **6 plaine**, **7 brume**.
  - bois (`treeMesh.js`) : direction de la branche à l'écran, fibres d'écorce ancrées (u, longueur), motif ancré ;
  - fleurs (`blossoms.js`) : grain léger ancré sur la position au repos ;
  - sol (`ground.js`) : brins penchés par le vent (`/ \` sur les touffes), plaine à motif étiré le long du rayon issu
    de l'arbre (6× au-delà de 26 m, 1× sous 14 m, couture d'angle fondue), brume au sol en plaques (32 → 40 m) ;
  - reliefs (`landscape.js`) : crête en traits seulement où elle penche, corps de roche à intensité douce et variantes
    de même encre, hachures parallèles à la crête sur les flancs raides, brume au pied, perspective aérienne par plan.
- **Réglages** (bloc de tête) : `FONT_SIZE` 9, `FONT_WEIGHT`, `LINE_HEIGHT` 1, rampes `RAMP_*` (dont `RAMP_PLAIN`,
  `RAMP_ROCK`, `RAMP_HAZE` ; `RAMP_LANDSCAPE` retirée), `WOOD/GRASS/RIDGE_GLYPHS`, `CROWN_CONTOUR`, couleurs
  `woodLight`, `blossomLight`, `plain`, `rock`, `rockFar`, `haze` (`landscape*` retirées), `AERIAL`, `SUPERSAMPLE` 2.
- **Divers** : tolérance de clic en px CSS fixes (22 px) ; `__sakura.stats.frames` (compteur d'images) ;
  `tests/verify.mjs config` ne dépend plus de la valeur de `FONT_SIZE`.
- **Outil** `node tools/finesse-shots.mjs [--sizes 11,9,7] [--perf] [--afk] [--ss n] [--html f] [--views …]` :
  copies temporaires du HTML par finesse, captures (1600×900 et 1080p), vignette 320 px, FPS plafonné et non plafonné,
  stabilité en rotation AFK (allers-retours A→B→A en ≤ 3 images, bruts et **pondérés par l'écart d'encre**).

### Mesures (1920×1080, Edge headless, UHD 630, `SUPERSAMPLE` 2 ; avant = 12 px, `SUPERSAMPLE` 3)
| | avant | 11 px | 9 px | 7 px |
|---|---|---|---|---|
| grille | 274×77 | 320×98 | 384×120 | 480×154 |
| rAF p95 calme / pluie max (~2 400 pétales) | 16,8 / 16,8 | 16,8 / 16,8 | 16,8 / 16,8 | 16,8 / 16,8 |
| images rendues sans vsync, pluie max | n. m. | 114 | 99 | 80 |
| AFK : allers-retours / s / 1000 cases (bruts) | 46,8 | 31,9 | 78,1 | 199 |
| AFK : idem pondérés par l'encre | 6,0 | 2,6 | 5,5 | 13,5 |
| dont roche / fleurs / bois / herbe / tapis (pondérés) | 0,9 / 4,3 / 4,4 / 7,9 / 7,9 | 3,1 / 6,5 / 6,8 / 0,8 / 20,7 | 15,6 / 7,2 / 7,3 / 1,4 / 20,8 | 48 / 7,1 / 8,0 / 4,4 / 20,8 |

- À `SUPERSAMPLE` 3 le prototype tombait à p95 33 ms (images sautées) : 2 donne la même taille d'échantillon en px
  qu'avant (12 px × 3). Pendant la mesure AFK la lecture GPU par image ralentit le rendu (55 / 55 / 48 / 41 i/s) :
  le mouvement par image y est plus grand qu'en vrai, surtout en 7 px.
- « Non plafonné » : seule la mesure sous pluie est fiable (au calme, le navigateur sans vsync bride à ~52 i/s).
- Captures et planches : `shots/session4/prototype/` (`planche-vue-depart.png`, `planche-vignettes-320.png`,
  `planche-zoom-references.png`, `<taille>-vue-depart-jour|nuit.png`, `-sol-plongee`, `-sol-rasant`, `-paysage-110`,
  `-1080-*`, `resume-prototype.json`, `resume-avant.json`) ; planches refaites par `python -I tools/prototype-sheets.py`. `shots/session4/avant-sakura-ascii.html` = HTML d'avant.
- Vue plongeante : le motif étiré de la plaine ne dessine pas de rayons vers le tronc (étirement nul sous 14 m).

### Reste à faire (phase 2, après le choix de la finesse)
1. Mettre la finesse choisie par défaut (`FONT_SIZE` dans `src/config.js` et `src/config/defaults.js`).
2. Stabilité : `verify.mjs stability` signale **1 case qui clignote** (≥ 8 changements en 2,5 s) à caméra fixe :
   la trouver (probablement trait d'herbe ou brume) et la corriger. Le **tapis de pétales** fourmille en AFK
   (20,8 contre 7,9) ; en 7 px, la **roche** aussi (48).
3. Brume et plaine : la bande de brume (`-`) se lit encore en rangées à l'horizon, surtout la nuit ; revoir
   `RAMP_HAZE` (sans `-` ?) et l'intensité. Lune : rampe `O 0 Q` qui se lit comme du texte, à revoir.
4. Régler toutes les vues de `tests/compare.mjs` (tronc, sol rasant et plongeant, paysages 20/110/200/290°, aube,
   crépuscule, nuit, couronne zoom, tapis, éclosion, graine spzwtq) ; pétales en vol avec les nouveaux traits.
5. Test **`stability-afk`** dans `verify.mjs` (reprendre `afkMeasure` de `tools/finesse-shots.mjs`) : mesure (b)
   pondérée avec un seuil, plus la mesure (a) (bande lointaine comparée à l'image précédente décalée).
6. `perf` : seuil p95 ≤ 17,5 ms sous pluie max en 1080p (au lieu de < 34 ms). Qualité automatique : elle ne descend
   jamais sous `SUPERSAMPLE` 2, donc ne fait plus rien par défaut ; décider s'il faut un autre levier.
7. Tous les modes de `verify.mjs` verts, `npm test`, captures `compare.mjs` dans `shots/session4/avant|apres|comparaison`.
8. Repli si `MAX_DRAW_BUFFERS < 6` : aujourd'hui un simple avertissement en console (8 sur l'UHD 630).
9. Mettre à jour la section « Pipeline ASCII » ci-dessous avec le pipeline final.

## 1. État du projet

- Livrable : `sakura-ascii.html` (≈ 654 Ko), un seul fichier, s'ouvre en `file://`, PC uniquement
  (le portrait 375 px est abandonné, voir la mémoire du projet).
- Sources : `src/` (bundle esbuild, three.js 0.187 inclus), réglages lisibles `src/config.js` copiés tels quels
  en tête du HTML, gabarit `src/index.template.html` (CSS, HUD, signature).
- Construction : `npm run build` (ou `npm run dev` pour surveiller). Le build vérifie maintenant que
  `src/config.js` et `src/config/defaults.js` ont **les mêmes clés et des types compatibles** ; des valeurs
  différentes sont acceptées et simplement listées (`[build] réglages différents des défauts (accepté) : …`).
- Tests (tous OK en fin de session, Edge headless, Intel UHD 630) :
  - `npm test` : déterminisme des arbres, couronnes d'un seul tenant (300 graines).
  - `node tests/verify.mjs <mode>` avec `smoke`, `stability`, `perf`, `step4`, `step5`, `step6`, `a11y`,
    `config`, `controls`, `afk`, `seed` (nouveau), `seeds [n]`, `portrait`.
  - `node tests/compare.mjs <html> <dossier>` : captures avant/après, toujours dans les mêmes conditions
    (1600×900, graine `sakura`, adulte, pleine floraison, cycles en pause, signature masquée).
  - `node tools/quick-shots.mjs <html> <dossier> [graine]` (nouveau) : 8 captures rapides du sol et du paysage,
    plus la densité d'encre par bande de 10 % de hauteur et l'histogramme des glyphes d'herbe en bas d'écran.
- Mesures : 0 case qui clignote (stabilité), 60 FPS (rAF médiane 16,7 ms, p95 16,8 ms) en 1920×1080 pendant
  une pluie de 2 300 pétales.

## 2. Ce qui a changé cette session

1. **Graine modifiable** (`src/hud.js`, `src/scene/seed.js`, `src/main.js`, CSS du gabarit).
   Double-clic sur « graine xxxxxx » (ou focus + Entrée/F2) → champ de saisie, graine sélectionnée.
   Entrée plante la graine (si elle a changé) et met `#seed=` à jour ; Échap, perte du focus ou clic ailleurs
   annule, et ce clic ne secoue pas l'arbre. Tant que le champ est ouvert, le gestionnaire des raccourcis ignore
   toute touche venant d'un champ de saisie. Validation `checkSeed()` : 1 à 32 caractères (`SEED_MAX_LENGTH`),
   espaces de bord retirés, pas de caractères de contrôle ; refus = soulignement ocre, petit tremblement
   (coupé si mouvement réduit) et message à gauche (« graine vide · », « 32 caractères au plus · »), champ
   laissé ouvert. Bloqué en mode AFK manuel ; activer le mode AFK referme une saisie en cours.
   Une graine plus longue que 32 caractères lue dans un lien `#seed=` est tronquée (avant : 64).
2. **Montagnes posées sur la plaine** (`src/scene/landscape.js`, `src/scene/ground.js`).
   - Cause : l'herbe disparaissait vers 30 m et le corps des reliefs s'effaçait 3 à 4 lignes sous la crête,
     d'où une bande vide de 10 à 13 lignes entre leur pied et l'herbe.
   - Reliefs : crête inchangée + **corps plein** jusqu'au pied (intensité `BODY = 0.3`, au milieu du palier
     « . » de `RAMP_LANDSCAPE`, donc aucune case qui hésite entre deux paliers), un peu plus bleu (ton + 0,35).
   - Sol : l'herbe continue, de plus en plus clairsemée, **jusqu'à l'anneau des collines** (fondu 41 → 44 m) ;
     la plaine lointaine reçoit au moins `0,85 × lumière du ciel` (nouvel uniform `uSkyLight` du sol, comme le
     paysage) pour ne pas s'éteindre avant les collines au crépuscule.
3. **Premier plan allégé** (`src/scene/ground.js`). Deux tailles de touffes (grille irrégulière, présence, taille,
   orientation et hauteur tirées au hasard, ancrées au sol), sur un fond d'herbe rase (`'`) clairsemée à
   l'échelle de 0,6 case. Densité modulée par des zones « fournies / clairsemées » d'environ 6 m. Raccord avec
   l'ancien semis de brins entre 18 et 30 m. Mesure (vue de départ, 25 % du bas) : ≈ 58 % de cases encrées au lieu
   de 84 % ; `'` 42 %, `!` 12 %, `|` 4 % (avant : 20 / 52 / 12 %).
4. **Vérification du rapport du 3 décembre** : toutes les modifications annoncées sont en place (voir § 4).
5. **Build** : contrôle de forme au lieu d'égalité stricte (`build.mjs`).
6. **Tests au pixel** : `verify.mjs stability` masque l'interface (`.hud`, boutons, signature) par une feuille
   de style `visibility: hidden; transition: none` le temps des deux captures, puis la retire.
   `compare.mjs` masque la signature (absente des références `shots/finition2`).
   Le test `afk` (démarrage progressif) était instable avant cette session (une image de 100 ms du navigateur
   ressemblait à un à-coup) : il compare maintenant chaque pas d'angle à `vitesse × durée réelle de l'image`.

Captures : `shots/session3/avant`, `shots/session3/apres`, côte à côte dans `shots/session3/comparaison`
(même nommage que `shots/finition2`). `shots/session3/avant-sakura-ascii.html` est le HTML de départ de la session.

## 3. Décisions

- Le build reproduit à l'identique les retouches manuelles (signature, aide `#ffe6ef`, `AFK_ORBIT_SPEED: 10`).
  Seules différences avec le HTML retouché à la main : fins de ligne LF du bloc de réglages, et la valeur par
  défaut interne du bundle passée de 4 à 10 (elle était restée à 4, sans effet visible).
- Corps des reliefs **uniforme** plutôt que bruité : la passe précédente avait supprimé le bruit pour éviter
  les « fragments de pointillés ». Le corps est un aplat de `.`, et la crête `:` le surmonte.
- Pas d'anisotropie dépendant de la caméra pour les touffes ni le bruit : la texture resterait mouvante pendant
  la rotation AFK. Tout est ancré dans le monde.
- Saisie de graine identique à l'actuelle → on ferme sans replanter.

## 4. Vérification du rapport du 3 décembre (« Now the remaining replacements… »)

Le script interrompu par l'assertion n'avait **rien écrit** (assertion avant écriture). Ses remplacements ont été
refaits juste après, en deux fois (un `sed` puis un second script). Contrôlé dans le code actuel :
- glyphes de pétale plus réservés au rose (`pinkCats` et `flying` supprimés de `AsciiRenderer.js` et `main.js`) ;
- `readCells(withColor)` + sonde couleur (`PROBE_FRAG` `uMode 1`) ; `diagPetalCells()` contrôle la couleur ;
- commentaire de `src/config.js` mis à jour ;
- paysage (3 plans de reliefs distincts, crête continue, sans bruit), sol (brins `' ! |`), graine `spzwtq`,
  vue de départ (78°, couronne ≈ moitié de la largeur), AFK automatique et manuel : présents et testés.
Rien ne manquait. Seul écart : le rapport annonçait 4 °/s pour l'AFK, c'est 10 °/s depuis votre retouche.

## 5. Pipeline ASCII (état à la fin de la session 4)

Tout est sur GPU ; le module `src/ascii/` ne connaît la scène que par le contrat de `asciiMaterial.js` et par la
fonction de ciel `skyColor(dir)` que la scène lui confie (`setSky`). L'état d'avant la session 4 est décrit dans
`git show 35ae5d1:NOTES-SESSION.md`.

### Grille
- Case = glyphe monospace en gras : `FONT_SIZE` 9 px × `LINE_HEIGHT` 1 (largeur = `measureText('M')` arrondie),
  × `devicePixelRatio` (plafonné à 2). Grille 320 × 100 en 1600×900, **384 × 120 en 1920×1080**, centrée.
- Atlas (`glyphAtlas.js`) : glyphes blancs sur noir, **encre mesurée** de chaque glyphe ; les rampes sont rangées
  par encre et la position d'un palier = `0,6 × √(encre/encre max) + 0,4 × pas régulier`.

### Passes (`AsciiRenderer.render`)
1. **Scène → 6 cibles MRT** à `cols × SS` par `rows × SS` (`SUPERSAMPLE` 2) : `(intensité, ton, éclat, couverture)`,
   familles 0–3, particules orientées, familles 4–7, extra `(trait cos 2θ, sin 2θ, motif, aérien)`, familles 8–11.
2. **Moyenne par case** (7 sorties) : tente `SS × SS` + bordure 0,3 ; barycentres (bords de la couronne).
3. **État** (ping-pong) : famille dominante (priorités ; on garde la précédente tant qu'elle vaut ≥ 70 % de la
   meilleure, et une case de fleurs tant qu'elle garde 10 % de fleur) ; **débruitage temporel** des petites
   variations d'intensité (`uDenoise` 0,45 sous 0,06 d'écart) ; perspective aérienne ; palier choisi par l'encre
   avec hystérésis en unités d'encre (× `hystK` par famille, tapis × 2, nuages × 1,5) ; variante tirée du motif
   ancré dans la scène ; **trait orienté** (seuil × `lineMinK` par famille, herbe × 0,45 ; hystérésis de
   couverture 0,2) ; contour de la couronne ; pétales. Sortie 2.w : **couverture solide** (masque du ciel).
4. **Halo + air** : source = couleur × intensité × `glowWeight` (alpha = solides proches, flouté avec le halo :
   bords pour le contre-jour) ; 2e sortie « air » (solide, solide × aérien, nuages) en filtrage linéaire.
5. **Ciel** (scène, `sky.js`, 2× la résolution des cases) : fond, lueur d'horizon, voile du soleil le jour,
   dégradé du couchant, soleil bas, hautes lumières compressées ; alpha = éblouissement. Option nuages en pixels.
6. **Rayons** (au couchant, soleil devant la caméra) : 32 pas vers le soleil, lumière du ciel découpée par les solides.
7. **Composition** : ciel masqué par les solides (fond sombre derrière eux), voile de brume (bande basse ≈ −3°,
   devant le lointain, couleur du ciel au couchant), rayons × éventail fixé autour du soleil, halo, puis glyphes :
   couleur de famille (ombres et lumières teintées séparément, brume prise dans le ciel), éblouissement près du
   soleil, liseré de contre-jour sur les solides au bord du ciel, pétales qui s'allument.

### Familles (réglées dans `src/main.js`, couleurs et rampes dans `src/config.js`)
| # | Famille | Rampe / traits | Couleurs |
|---|---|---|---|
| 0 | fleurs, pétales | `RAMP_BLOSSOM`, contour `CROWN_CONTOUR`, `PETAL_GLYPHS` | blossom → blossomDeep, lumière blossomLight |
| 1 | bois | `RAMP_WOOD` + `WOOD_GLYPHS` | wood → woodBark, lumière woodLight (brun-gris) |
| 2 | herbe (brins `grass.js`, herbe rase et semis du sol) | `RAMP_GRASS` + `GRASS_GLYPHS` | grass → grassTip |
| 3 | lune, étoiles, lucioles (calées sur la grille) | `RAMP` (symboles seuls) | star → moon |
| 4 | reliefs (terrain 3D) | `RIDGE_GLYPHS` (pentes), `RAMP_ROCK` (replats) | rock → rockFar |
| 5 | tapis de pétales | `PETAL_GROUND_GLYPHS` en 2 paliers | blossom → blossomDeep |
| 6 | plaine lointaine | `RAMP_PLAIN` | plain → grassTip |
| 7 | brume (semis) | `RAMP_HAZE` | haze → rockFar |
| 8 | nuages | `RAMP_CLOUD` | cloud → sunsetCloud |
| 9–11 | réserve | — | — |

### Scène (ce qui alimente le contrat)
- `sky.js` : course du soleil `SUN` / `sunCourse` (lever derrière la caméra de départ, culmination 38° à ~80° à
  gauche, coucher 22° à gauche dans le champ, jour 0,515) ; lumière de la scène = cette direction, hauteur ≥ 6° ;
  lune (disque visible à droite, calé sur la grille) ; étoiles et lucioles calées ; nuages en caractères (dôme
  200 m, grain en azimut/hauteur à ~2,2 cases, variantes à ~3 cases) ; `SKY_GLSL` (passe ciel).
- `landscape.js` : 3 bandes de terrain polaires (360 × 18), profil de crête par graine, ravines, normales CPU ;
  tout le corps en traits le long de la pente, éclat par la lumière ; crête en traits là où elle penche.
- `ground.js` : herbe rase, semis lointain clairsemé (variantes de même encre), plaine à motif étiré, tapis de
  pétales (bruit à l'échelle de l'empreinte d'une case dans sa plus grande dimension).
- `grass.js` : ≈ 1 300 touffes de brins (seed fixe), effacées entre 11 et 16,5 m de la caméra, rases sous la couronne.
- `blossoms.js` : transmission en contre-jour.

### Règles qui ont tenu (stabilité)
- Rien de plus fin que ~2–3 cases dans un motif ancré dans le monde (variantes, grains) : sinon il crépite en
  rotation AFK (la caméra défile d'environ une case par image).
- Pas de motif périodique qui fait basculer une case entre trait et non-trait (hachures en bandes : abandonnées).
- Un point lumineux (étoile, lune) se cale sur la grille des cases.
- Un objet fin (brin) garde au moins un sous-échantillon de largeur, et s'efface avant d'être réduit à une case.
- Toute base de `pow()` est bornée à zéro (un arrondi négatif donne NaN : colonne noire au point anti-solaire).

### Réglages (bloc en tête du HTML = `src/config.js`, bornes dans `src/config/defaults.js`)
Grille, rampes, traits, couleurs (dont soleil et couchant), `GLOW`, `DECOR_BRIGHTNESS`, `LANDSCAPE`, `AERIAL`,
`SKY { sun, sunset, rays, clouds, cloudsAsText }`, `SUPERSAMPLE` 2, `HYSTERESIS`, `FPS`, arbre, vent, cycles,
caméra, interface, AFK. `loadConfig` accepte les booléens. Qualité automatique : ne descend jamais sous
`SUPERSAMPLE` 2, donc ne fait rien par défaut (60 i/s tenus, voir mesures).

### Tests à garder verts
`npm test` ; `verify.mjs` : `smoke` (dont icônes), `stability` (0 case qui clignote : 3 retours A→B→A rapides en
2,5 s, jour/couchant/nuit), `stability-afk` (total ≤ 6, tapis ≤ 8, roche ≤ 5, herbe ≤ 8 si ≥ 50 cases),
`perf` (p95 ≤ 17,5 ms en 1080p sous pluie max, jour et couchant — **sur secteur** : sur batterie Edge est bridé
à 30 i/s), `palette`, `a11y`, `config`, `controls`, `afk`, `seed`, `seeds`. Session 5 : `slide --runs 3` (pire et
moyenne ; un seul passage ne permet pas de conclure), tronc jugé à 2 s.

## 6. Ce qui reste ouvert (fin de session 4)

- **Choix du tronc** : brun-gris livré à titre provisoire ; gris acier foncé en commentaire dans le bloc de
  réglages (`shots/session4/tronc-variantes.png`). À trancher par l'utilisateur.
- Non vérifié : l'onglet réel (capture d'écran bloquée par l'antivirus, Edge introuvable pour l'outil de bureau ;
  icônes contrôlées dans la page par `smoke`) ; écran à DPR 1,5 ou 2 ; sensation réelle en rotation AFK (mesurée
  seulement) ; autre carte graphique que l'UHD 630.
- Tapis de pétales au couchant : selon le passage de la rotation, 0 à ~15 allers-retours pour 1000 cases sur ~55
  cases (seuil 8) : quelques cases de bord de tapis hésitent avec l'herbe rase.
- Repli si `MAX_DRAW_BUFFERS < 7` (6 sorties de scène, 7 de moyenne) : simple avertissement en console.
- Propositions notées : signature au démarrage du mode AFK ; voir aussi la section « Propositions » du compte rendu.
