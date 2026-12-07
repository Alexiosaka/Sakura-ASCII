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
  FONT_SIZE: 12,                    // taille de police en px (6–40) ; plus petit = plus de détails, plus de calcul
  FONT_FAMILY: 'Menlo, Consolas, "Courier New", monospace', // polices locales uniquement, monospace en dernier recours
  LINE_HEIGHT: 1.15,                // hauteur d'une ligne de caractères, en multiple de FONT_SIZE

  // Paliers de densité, du plus léger (vide) au plus dense, une rampe par famille.
  // Chaque palier est un TABLEAU de caractères simples ; quand il y en a
  // plusieurs, chaque case de l'écran en choisit un une fois pour toutes
  // (pas de scintillement). Seulement des symboles, pas de lettres.
  // Un pétale est toujours dessiné en rose : c'est sa couleur qui le distingue,
  // les autres familles peuvent donc employer les mêmes glyphes (| pour l'herbe).
  RAMP_BLOSSOM: [[" "], ["."], [":"], ["*"], ["%"], ["&"], ["@"]], // fleurs : glyphes ronds, aucun trait horizontal
  RAMP_WOOD: [[" "], ["."], [":"], ["+"], ["="], ["%"], ["#"]],     // bois : plafonné à #, glyphes distincts de l'herbe
  RAMP_GRASS: [[" "], ["'"], ["!"], ["!", "|"], ["|"]], // herbe : traits verticaux qui s'allongent
  RAMP_LANDSCAPE: [[" "], ["."], ["."], [":"], [":"], [";"]],     // collines et montagnes lointaines : très léger
  RAMP: [[" "], ["."], [":"], ["+"], ["%"], ["#"], ["@"]],          // lumières du ciel (lune, étoiles)

  // Glyphes d'un pétale isolé selon son orientation à l'écran, dans CET ORDRE :
  //   [horizontal, diagonale descendante, vertical, diagonale montante, de biais, de face]
  // Écrit en tableau exprès : "\\" vaut UN seul caractère \ (barre oblique inverse).
  // Dans une chaîne unique, "\~" perdrait sa barre sans la moindre erreur.
  PETAL_GLYPHS: ["-", "\\", "|", "/", "~", "*"],
  // Glyphes plats d'un pétale posé au sol (4, du plus léger au plus marqué) ;
  // servent aussi au tapis de pétales sous la couronne.
  PETAL_GROUND_GLYPHS: [".", ",", "~", "-"],

  // --- Couleurs (hexadécimal #rrggbb) ---------------------------------
  COLORS: {
    background: "#141518",          // fond de nuit (presque noir)
    backgroundDay: "#151922",       // fond de jour : à peine plus bleuté, il reste sombre
    wood: "#8d929b",                // bois : gris acier
    woodBark: "#5c6069",            // bandes de l'écorce (lenticelles)
    blossom: "#f4a3c0",             // fleurs ouvertes : le rose d'accent
    blossomDeep: "#d65f8c",         // bourgeons et cœurs de grappes
    grass: "#5d6b58",               // herbe : vert-gris
    grassTip: "#a08a52",            // pointes d'herbe : ocre
    landscape: "#8995ab",           // collines proches : gris-bleu
    landscapeFar: "#5e6a82",        // montagnes lointaines : plus bleues, plus effacées
    star: "#c3c8d4",                // étoiles et lucioles
    moon: "#e4e1d0",                // lune
  },
  GLOW: 0.35,                       // force du halo additif (0 = aucun)
  // Luminosité du décor (sol, tronc, branches, paysage, lueur d'horizon) : 1 = réglage conseillé,
  // 0.6 = plus sombre et contrasté, 1.4 = décor très lisible. Le rose reste toujours le plus lumineux.
  DECOR_BRIGHTNESS: 1,
  LANDSCAPE: 1,                     // présence des collines et montagnes de fond (0 = aucune, 2 = marquées)

  // --- Rendu et fluidité ----------------------------------------------
  SUPERSAMPLE: 3,                   // échantillons par côté de case (1–4) : plus haut = plus doux, plus coûteux
  HYSTERESIS: 0.2,                  // marge avant qu'une case change de palier (0–0.49) : plus haut = plus stable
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
