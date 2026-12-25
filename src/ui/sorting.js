'use strict';
// Tri et regroupement de la liste. Une information inconnue va toujours à la fin, quel que soit le sens.

const GENRES = {
  'Role-playing (RPG)': 'Jeu de rôle',
  Adventure: 'Aventure',
  Indie: 'Indépendant',
  Simulator: 'Simulation',
  Shooter: 'Tir',
  Tactical: 'Tactique',
  Strategy: 'Stratégie',
  MOBA: 'MOBA',
  Sport: 'Sport',
  'Real Time Strategy (RTS)': 'Stratégie en temps réel',
  Puzzle: 'Réflexion',
  'Point-and-click': 'Pointer-cliquer',
  Racing: 'Course',
  Platform: 'Plateforme',
  Arcade: 'Arcade',
  Fighting: 'Combat',
  'Turn-based strategy (TBS)': 'Stratégie au tour par tour',
  'Card & Board Game': 'Cartes et plateau',
  'Quiz/Trivia': 'Quiz',
  'Visual Novel': 'Roman visuel',
  "Hack and slash/Beat 'em up": 'Action',
  Music: 'Musique',
  Pinball: 'Flipper',
};
const genreName = (n) => GENRES[n] || n;
// « Indépendant » et « Aventure » concernent presque tout : on préfère un genre plus parlant s'il existe.
const mainGenre = (g) => {
  const all = g.genres || [];
  const pick = all.find((x) => !['Indie', 'Adventure'].includes(x)) || all.find((x) => x !== 'Indie') || all[0];
  return pick ? genreName(pick) : null;
};

const fileSize = (b) =>
  b >= 1e9 ? `${(b / 1073741824).toFixed(b < 10737418240 ? 1 : 0).replace('.', ',')} Go` : `${Math.max(1, Math.round(b / 1048576))} Mo`;

// value : donnée triée (null si inconnue) ; orders : [sens normal, sens inverse] ; hint : texte affiché sous le jeu
const AZ = ['De A à Z', 'De Z à A'];
const SORTS = {
  title: { name: 'Titre', value: (g) => g.title, orders: AZ },
  last: {
    name: 'Dernière partie',
    value: (g) => g.last || null,
    orders: ['Plus récentes d’abord', 'Plus anciennes d’abord'],
    hint: (g) => ago(g.last),
  },
  time: {
    name: 'Temps de jeu',
    value: (g) => (g.timeKnown ? g.seconds : null),
    orders: ['Plus joués d’abord', 'Moins joués d’abord'],
    hint: (g) => (g.seconds ? duration(g.seconds) : 'Jamais joué'),
  },
  released: {
    name: 'Date de sortie',
    value: (g) => g.released || null,
    orders: ['Plus récents d’abord', 'Plus anciens d’abord'],
    hint: (g) => String(new Date(g.released).getFullYear()),
  },
  rating: {
    name: 'Note',
    value: (g) => g.rating || null,
    orders: ['Mieux notés d’abord', 'Moins bien notés d’abord'],
    hint: (g) => `${Math.round(g.rating)}/100`,
  },
  size: {
    name: 'Taille sur le disque',
    value: (g) => g.size || null,
    orders: ['Plus gros d’abord', 'Plus légers d’abord'],
    hint: (g) => fileSize(g.size),
  },
  added: {
    name: 'Date d’ajout',
    value: (g) => g.addedAt || null,
    orders: ['Plus récents d’abord', 'Plus anciens d’abord'],
    hint: (g) => `Ajouté ${ago(g.addedAt).toLowerCase()}`,
  },
  source: { name: 'Provenance', value: (g) => SOURCES[g.source] || null, orders: AZ },
};

const DAY = 864e5;
// Chaque regroupement renvoie [rang, nom du groupe].
const step = (value, steps, none) => {
  if (!value) return [99, none];
  const i = steps.findIndex(([min]) => value >= min);
  return [i, steps[i][1]];
};
const GROUPS = {
  none: { name: 'Aucun' },
  genre: {
    name: 'Genre',
    of: (g) => {
      const n = mainGenre(g);
      return n ? [0, n] : [1, 'Genre inconnu'];
    },
  },
  source: { name: 'Provenance', of: (g) => [Object.keys(SOURCES).indexOf(g.source), SOURCES[g.source]] },
  last: {
    name: 'Dernière partie',
    of: (g) => {
      const d = g.last ? Math.floor((Date.now() - g.last) / DAY) : null;
      if (d === null) return [9, 'Jamais ou inconnue'];
      return d < 7
        ? [0, 'Cette semaine']
        : d < 31
          ? [1, 'Ce mois-ci']
          : d < 183
            ? [2, 'Ces six derniers mois']
            : d < 365
              ? [3, 'Cette année']
              : [4, 'Il y a plus d’un an'];
    },
  },
  time: {
    name: 'Temps de jeu',
    of: (g) =>
      step(
        g.seconds,
        [
          [360000, '100 heures et plus'],
          [72000, 'De 20 à 100 heures'],
          [18000, 'De 5 à 20 heures'],
          [3600, 'De 1 à 5 heures'],
          [0, 'Moins d’une heure'],
        ],
        'Jamais joué ou inconnu',
      ),
  },
  year: {
    name: 'Année de sortie',
    of: (g) => {
      if (!g.released) return [9999, 'Date inconnue'];
      const y = new Date(g.released).getFullYear();
      return [3000 - y, String(y)];
    },
  },
  letter: {
    name: 'Lettre',
    of: (g) => {
      const c = plain(g.title)[0]?.toUpperCase();
      return /[A-Z]/.test(c || '') ? [1, c] : [0, '0 à 9'];
    },
  },
};

function sortGames(list, { by, dir, favFirst }) {
  const s = SORTS[by] || SORTS.title,
    title = (a, b) => a.title.localeCompare(b.title, 'fr', { numeric: true });
  return list.sort((a, b) => {
    if (favFirst && !a.favorite !== !b.favorite) return a.favorite ? -1 : 1;
    const x = s.value(a),
      y = s.value(b);
    if (x === null || y === null) return x === y ? title(a, b) : x === null ? 1 : -1;
    const c = typeof x === 'string' ? x.localeCompare(y, 'fr', { numeric: true }) : y - x;
    return c * dir || title(a, b);
  });
}

// [{ name, games }] dans l'ordre d'affichage
function groupGames(list, group) {
  const of = GROUPS[group]?.of;
  if (!of) return [{ name: null, games: list }];
  const map = new Map();
  for (const g of list) {
    const [rank, name] = of(g);
    if (!map.has(name)) map.set(name, { rank, name, games: [] });
    map.get(name).games.push(g);
  }
  return [...map.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'fr'));
}
