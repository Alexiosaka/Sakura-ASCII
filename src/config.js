/* =====================================================================
   RÉGLAGES — Sakura ASCII
   ---------------------------------------------------------------------
   Modifie les valeurs ci-dessous puis recharge la page : rien à
   reconstruire. Une valeur absente, mal typée ou hors bornes reprend
   sa valeur par défaut, et un message discret s'affiche en bas à gauche.
   Si ce bloc contient une erreur de syntaxe (virgule oubliée…), la page
   démarre quand même avec toutes les valeurs par défaut.
   ===================================================================== */
window.SAKURA_CONFIG = {
  // --- Grille de caractères ------------------------------------------
  // La grille ne touche pas l'interface (aide, graine, boutons, signature), qui garde sa taille.
  FONT_SIZE: 9,                     // taille des caractères en px (6–40) ; plus petit = plus fin, plus de calcul
                                    //   10 ≈ 320 colonnes en 1920 px, 9 ≈ 384, 7 ≈ 480
  FONT_WEIGHT: "bold",              // "bold" (gras : plus d'encre, lisible en petit) ou "normal"
  FONT_FAMILY: 'Menlo, Consolas, "Courier New", monospace', // polices locales uniquement, monospace en dernier recours
  LINE_HEIGHT: 1.0,                 // hauteur d'une ligne de caractères, en multiple de FONT_SIZE
  CELL_WIDTH: 0,                    // largeur d'une case en px (0 = celle de la police, ≈ 5 px en 9 px) ;
                                    //   9 = cases presque carrées, comme une trame de points (moins de colonnes)

  // Formes dessinées : ces caractères ne viennent pas de la police, ils sont dessinés à la taille de la case
  // et s'emploient dans les rampes et les traits ci-dessous comme n'importe quel caractère :
  //   ronds  · ∙ • ● ⬤  (5 tailles : SHAPES.dot)      rond chaud ✧ (reflet, taille ⬤)
  //   tirets ‐ – —      (3 longueurs : SHAPES.dash)   traits ─ ╲ │ ╱ (horizontal, descendant, vertical, montant)
  //   petit trait vertical ╵
  SHAPES: {
    dot: [0.25, 0.38, 0.5, 0.62, 0.75], // diamètre des 5 ronds, en part du pas de la trame (largeur de case)
    dotRows: 1,                     // ronds et tirets par case, empilés (2 : trame presque carrée en cases 5 × 9)
    dash: [0.45, 0.7, 0.95],        // longueur des 3 tirets, en part de la largeur de case
    stroke: 0.28,                   // épaisseur des traits et tirets, en part de la largeur de case (1 px au moins)
    sdfDots: true,                  // true : ronds des fleurs dessinés au rayon continu (suit la lumière sans paliers),
                                    //   décalés vers l'intérieur au bord de la couronne ; false : les 5 ronds ci-dessus
    longStroke: 1,                  // longueur des traits des rameaux et des brins, en hauteur de case (1 = dans la case) ;
                                    //   1.8 = brins fins plus longs qu'une case (coûteux : 30 i/s au couchant en 1080p
                                    //   sur une carte modeste avec les cases fines ; tenu avec CELL_WIDTH 9)
    fineRows: 2,                    // trame fine des fleurs : ronds empilés par case, chacun éclairé par sa fleur
                                    //   (0 = un rond par case ; 2 = pas presque carré, l'arbre plus fin que le décor)
    byShape: false,                 // bords de l'écorce et des reliefs : caractère choisi d'après la forme du bord
                                    //   (bords plus nets, mais la roche fourmille en rotation : 19 contre 6 sans, session 6)
  },
  // Fond doux : sous les formes, chaque objet laisse sa couleur, atténuée et lissée (aucune grille)
  PAINT: {
    strength: 0.35,                 // force du fond (0 = formes sur le ciel, comme avant ; 1 = très présent)
    night: 0.45,                    // la nuit, la force est multipliée par ceci (la nuit reste sombre)
    softness: 0.5,                  // flou du fond, en sous-échantillons (0 = net ; 1 avant la session 7 ter)
    body: 0.32,                     // corps de la couronne et du bois : matière opaque, éclairée (0 = voile d'avant)
  },

  // Rampes : paliers de densité, une par famille. Chaque palier est un TABLEAU de caractères ;
  // quand il y en a plusieurs, la scène choisit lequel (un motif ancré dans le monde : les variantes
  // glissent avec elle, sans scintiller). Tous les caractères ASCII imprimables sont permis, plus les
  // formes dessinées ci-dessus. L'ordre n'a pas d'importance : les paliers sont rangés automatiquement
  // selon l'encre réelle de chaque glyphe (premier palier vide [" "] conseillé).
  RAMP_BLOSSOM: [[" "], ["·"], ["∙"], ["•"], ["●"], ["⬤", "⬤", "⬤", "⬤", "⬤", "⬤", "⬤", "✧"]], // fleurs : ronds qui grossissent avec la lumière ; 1 sur 8 du plus gros est un reflet chaud
  RAMP_WOOD: [[" "], ["."], ["'"], [":"], ["!"], ["i"], ["|", "l"], ["[", "]"], ["#"]],       // écorce : fibres verticales, sans lettres (matière : caractères)
  RAMP_GRASS: [[" "], ["·"], ["╵"], ["∙"], ["│"]],                                            // herbe rase et semis : points fins et petits traits
  RAMP_PLAIN: [[" "], ["·", "‐"], ["–", "∙"], ["—"]],                                         // plaine lointaine : tirets et points fins, comme une eau calme
  RAMP_ROCK: [[" "], ["'", "`"], [":", ";"], ["=", "+"], ["*", "^"], ["%", "#"]],                        // reliefs : replats et crêtes plates (les pentes sont en traits : RIDGE_GLYPHS)
  RAMP_HAZE: [[" "], ["·"], ["·"], ["∙"]],             // brume au pied des reliefs : points très fins (le voile lui-même est en lumière, sans glyphes)
  RAMP: [[" "], ["·"], ["∙"], ["•"], ["●"], ["⬤"]],    // lumières du ciel (lune, étoiles) : ronds fins
  RAMP_CLOUD: [[" "], [".", "`", ","], ["-", "'", "~"], ["~", "="]], // nuages fins : semis léger, glyphes à hauteurs variées (pas de rangées)

  // Traits orientés : direction tirée de la géométrie, dans CET ORDRE :
  //   [horizontal, diagonale descendante, vertical, diagonale montante]  ("\\" = UN seul caractère \)
  WOOD_GLYPHS: ["─", "╲", "│", "╱"],  // rameaux fins et bords du tronc, le long de la branche (traits dessinés)
  GRASS_GLYPHS: ["─", "╲", "│", "╱"], // brins couchés par le vent (traits dessinés)
  RIDGE_GLYPHS: ["-", "\\", "|", "/"], // crêtes et hachures des reliefs, le long de la pente (matière : caractères)
  // Contour de la couronne (case à moitié couverte de fleurs, au bord), selon le côté :
  //   [haut, haut-droite, droite, bas-droite, bas, bas-gauche, gauche, haut-gauche]
  CROWN_CONTOUR: ["∙", "∙", "•", "∙", "∙", "∙", "•", "∙"],

  // Glyphes d'un pétale isolé selon son orientation à l'écran, dans CET ORDRE :
  //   [horizontal, diagonale descendante, vertical, diagonale montante, de biais, de face]
  // Écrit en tableau exprès : "\\" vaut UN seul caractère \ (barre oblique inverse).
  // Dans une chaîne unique, "\~" perdrait sa barre sans la moindre erreur.
  PETAL_GLYPHS: ["─", "╲", "│", "╱", "∙", "•"],
  // Glyphes plats d'un pétale posé au sol (4, du plus léger au plus marqué) ;
  // servent aussi au tapis de pétales sous la couronne.
  PETAL_GROUND_GLYPHS: ["·", "∙", "‐", "–"],

  // --- Couleurs (hexadécimal #rrggbb) ---------------------------------
  // Les tons sont continus : chaque famille va de son ombre à sa lumière selon l'intensité.
  COLORS: {
    background: "#141518",          // fond de nuit (presque noir)
    backgroundDay: "#151922",       // fond de jour : à peine plus bleuté, il reste sombre
    // bois : brun-gris (variante gris acier foncé : wood "#5f6672", woodBark "#40454e", woodLight "#8d95a3")
    wood: "#6e6761",                // bois
    woodBark: "#4a4541",            // bandes de l'écorce (lenticelles)
    woodLight: "#9c9288",           // bois en pleine lumière (reste sous le rose des fleurs)
    blossom: "#f4a3c0",             // fleurs ouvertes : le rose d'accent
    blossomDeep: "#d65f8c",         // bourgeons et cœurs de grappes
    blossomLight: "#ffc2d9",        // fleurs en pleine lumière
    grass: "#5d6b58",               // herbe : vert-gris
    grassTip: "#a08a52",            // pointes d'herbe : ocre
    plain: "#66705a",               // plaine lointaine : plus chaude et plus douce que les reliefs
    rock: "#8995ab",                // collines proches : gris-bleu minéral
    rockFar: "#5e6a82",             // montagnes lointaines : plus bleues
    haze: "#4f5a74",                // brume : le lointain tend vers cette couleur (perspective aérienne)
    star: "#c3c8d4",                // étoiles et lucioles
    moon: "#e4e1d0",                // lune
    // soleil et couchant (couleurs sourdes : le rose des fleurs reste l'accent)
    sunDay: "#ffe6c0",              // lueur du soleil le jour : un voile blanc chaud, jamais un disque
    sunCore: "#ffd29a",             // cœur du soleil bas (surexposé, sans contour)
    sunsetLow: "#e07a4f",           // couchant : orange cuivré à l'horizon…
    sunsetMid: "#c0607f",           //   … rose ancien un peu plus haut…
    sunsetHigh: "#4a3a74",          //   … violet sombre vers le haut et à l'opposé du soleil
    sunsetCloud: "#ffad85",         // dessous des nuages éclairé par le soleil couchant
    cloud: "#75728c",               // nuages à l'ombre (et de jour)
    backlight: "#ffc06a",           // contre-jour doré : bords de la couronne, crêtes, pétales dans la lumière
    shadowDusk: "#8f86c8",          // teinte des ombres au couchant (violette)
  },
  GLOW: 0.35,                       // force du halo additif (0 = aucun)
  // Luminosité du décor (sol, tronc, branches, paysage, lueur d'horizon) : 1 = réglage conseillé,
  // 0.6 = plus sombre et contrasté, 1.4 = décor très lisible. Le rose reste toujours le plus lumineux.
  DECOR_BRIGHTNESS: 1,
  LANDSCAPE: 1,                     // présence des collines et montagnes de fond (0 = aucune, 2 = marquées)
  AERIAL: 1,                        // perspective aérienne : plans lointains plus pâles, plus bleus, moins contrastés (0–2)
  // Ciel : forces de 0 (aucun) à 2 (marqué), 1 = réglage conseillé
  SKY: {
    sun: 1,                         // lueur du soleil le jour (voile lumineux côté soleil, surexposition légère)
    sunset: 1,                      // couchant : dégradé, soleil bas, contre-jour doré, ombres violettes
    rays: 1,                        // rayons crépusculaires entre les reliefs
    clouds: 1,                      // nuages fins (surtout au couchant)
    cloudsAsText: true,             // true : nuages en caractères ; false : nuages lisses, en lumière (comparaison)
    mountainBackdrop: 1,            // fond des montagnes : leur matière sombre derrière leurs traits (0 = traits posés sur le ciel)
  },

  // --- Rendu et fluidité ----------------------------------------------
  SUPERSAMPLE: 2,                   // échantillons par côté de case (1–4) : plus haut = plus doux, plus coûteux
                                    //   (2 avec la grille fine : chaque échantillon garde la taille qu'il avait en 12 px × 3)
  HYSTERESIS: 0.35,                 // marge avant qu'une case change de palier (0–0.49) : plus haut = plus stable
                                    // (la marge suit le contenu de la scène : elle ne colle plus la texture à l'écran)
  FPS: 60,                          // images par seconde visées (30 = comme la référence)

  // --- Arbre, fleurs, pétales -----------------------------------------
  FLOWER_DENSITY: 1,                // densité des grappes de fleurs (0–3)
  MAX_PETALS: 2500,                 // nombre maximal de pétales simultanés (en l'air + au sol)
  PETAL_RATE: 14,                   // pétales détachés par seconde en pleine floraison
  GROW_SECONDS: 7,                  // durée de la pousse d'un nouvel arbre

  // --- Vent ------------------------------------------------------------
  BREEZE: 0.35,                     // brise de fond permanente (0 = air immobile)
  MOUSE_WIND: 1,                    // force du vent créé par la souris
  BRANCH_FLEX: 1,                   // souplesse des branches fines

  // --- Cycles -----------------------------------------------------------
  DAY_CYCLE_SECONDS: 240,           // durée d'un jour complet (jour + nuit)
  BLOOM_CYCLE_SECONDS: 180,         // durée d'un cycle bourgeons → floraison → chute → repos

  // --- Caméra ------------------------------------------------------------
  CAMERA: {
    fov: 38,                        // angle de vue vertical, en degrés
    distance: 10.5,                 // distance de départ
    minDistance: 6,                 // zoom avant maximal
    maxDistance: 17,                // zoom arrière maximal
    minPolarDeg: 25,                // vue la plus plongeante (0 = à la verticale)
    maxPolarDeg: 86,                // vue la plus rasante (90 = au ras du sol)
  },

  // --- Interface ---------------------------------------------------------
  HELP_SECONDS: 8,                  // durée d'affichage de l'aide au démarrage (H la rappelle)

  // --- Mode AFK (la caméra tourne seule autour de l'arbre) -------------------
  AFK_SECONDS: 30,                  // inactivité (ni souris ni clavier) avant la rotation automatique ; 0 = jamais
  AFK_ORBIT_SPEED: 10,              // vitesse de rotation, en degrés par seconde (10 = un tour en 36 s ; 4 = 90 s)
};
