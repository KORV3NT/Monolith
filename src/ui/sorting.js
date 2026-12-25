'use strict';
// Tri et regroupement de la liste. Une information inconnue va toujours à la fin, quel que soit le sens.

// Les genres arrivent en anglais, et servent donc directement de clés de traduction.
const genreName = (n) => t(n);
// « Indépendant » et « Aventure » concernent presque tout : on préfère un genre plus parlant s'il existe.
const mainGenre = (g) => {
  const all = g.genres || [];
  const pick = all.find((x) => !['Indie', 'Adventure'].includes(x)) || all.find((x) => x !== 'Indie') || all[0];
  return pick ? genreName(pick) : null;
};

const fileSize = (b) => {
  const [value, unit] = b >= 1e9 ? [b / 1073741824, 'gigabyte'] : [Math.max(1, b / 1048576), 'megabyte'];
  return new Intl.NumberFormat(LOCALE, { style: 'unit', unit, maximumFractionDigits: b >= 1e9 && value < 10 ? 1 : 0 }).format(value);
};

// value : donnée triée (null si inconnue) ; orders : [sens normal, sens inverse] ; hint : texte affiché sous le jeu
const AZ = [t('A to Z'), t('Z to A')];
const SORTS = {
  title: { name: t('Title'), value: (g) => g.title, orders: AZ },
  last: {
    name: t('Last played'),
    value: (g) => g.last || null,
    orders: [t('Newest first'), t('Oldest first')],
    hint: (g) => ago(g.last),
  },
  time: {
    name: t('Playtime'),
    value: (g) => (g.timeKnown ? g.seconds : null),
    orders: [t('Most played first'), t('Least played first')],
    hint: (g) => (g.seconds ? duration(g.seconds) : t('Not played yet')),
  },
  released: {
    name: t('Release date'),
    value: (g) => g.released || null,
    orders: [t('Newest first'), t('Oldest first')],
    hint: (g) => String(new Date(g.released).getFullYear()),
  },
  rating: {
    name: t('Score'),
    value: (g) => g.rating || null,
    orders: [t('Best rated first'), t('Lowest rated first')],
    hint: (g) => `${Math.round(g.rating)}/100`,
  },
  size: {
    name: t('Size on disk'),
    value: (g) => g.size || null,
    orders: [t('Largest first'), t('Smallest first')],
    hint: (g) => fileSize(g.size),
  },
  added: {
    name: t('Date added'),
    value: (g) => g.addedAt || null,
    orders: [t('Newest first'), t('Oldest first')],
    hint: (g) => capitalize(t('Added {when}', { when: when(g.addedAt) })),
  },
  source: { name: t('Source'), value: (g) => SOURCES[g.source] || null, orders: AZ },
};

const DAY = 864e5;
// Chaque regroupement renvoie [rang, nom du groupe].
const step = (value, steps, none) => {
  if (!value) return [99, none];
  const i = steps.findIndex(([min]) => value >= min);
  return [i, steps[i][1]];
};
const GROUPS = {
  none: { name: t('None') },
  genre: {
    name: t('Genre'),
    of: (g) => {
      const n = mainGenre(g);
      return n ? [0, n] : [1, t('Unknown genre')];
    },
  },
  source: { name: t('Source'), of: (g) => [Object.keys(SOURCES).indexOf(g.source), SOURCES[g.source]] },
  last: {
    name: t('Last played'),
    of: (g) => {
      const d = g.last ? Math.floor((Date.now() - g.last) / DAY) : null;
      if (d === null) return [9, t('Never or unknown')];
      return d < 7
        ? [0, t('This week')]
        : d < 31
          ? [1, t('This month')]
          : d < 183
            ? [2, t('Last six months')]
            : d < 365
              ? [3, t('This year')]
              : [4, t('Over a year ago')];
    },
  },
  time: {
    name: t('Playtime'),
    of: (g) =>
      step(
        g.seconds,
        [
          [360000, t('100 hours or more')],
          [72000, t('20 to 100 hours')],
          [18000, t('5 to 20 hours')],
          [3600, t('1 to 5 hours')],
          [0, t('Less than an hour')],
        ],
        t('Never played or unknown'),
      ),
  },
  year: {
    name: t('Release year'),
    of: (g) => {
      if (!g.released) return [9999, t('Unknown date')];
      const y = new Date(g.released).getFullYear();
      return [3000 - y, String(y)];
    },
  },
  letter: {
    name: t('Letter'),
    of: (g) => {
      const c = plain(g.title)[0]?.toUpperCase();
      return /\p{L}/u.test(c || '') ? [1, c] : [0, '0–9'];
    },
  },
};

function sortGames(list, { by, dir, favFirst }) {
  const s = SORTS[by] || SORTS.title,
    title = (a, b) => a.title.localeCompare(b.title, LOCALE, { numeric: true });
  return list.sort((a, b) => {
    if (favFirst && !a.favorite !== !b.favorite) return a.favorite ? -1 : 1;
    const x = s.value(a),
      y = s.value(b);
    if (x === null || y === null) return x === y ? title(a, b) : x === null ? 1 : -1;
    const c = typeof x === 'string' ? x.localeCompare(y, LOCALE, { numeric: true }) : y - x;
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
  return [...map.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, LOCALE));
}
