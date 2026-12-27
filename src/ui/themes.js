'use strict';
// Un design = une mise en page (classe CSS « d-… ») + des réglages de départ, tous modifiables ensuite.
// backdrop : derrière la bibliothèque, le jeu choisi (game), l'image de l'utilisateur (image) ou rien (none).
const DESIGNS = {
  cinema: {
    name: t('Cinema'),
    text: t('The selected game fills the screen, like on a console.'),
    set: {
      theme: 'nuit',
      titleFont: 'Unbounded',
      bodyFont: 'Onest',
      radius: 14,
      cardWidth: 170,
      gap: 18,
      hover: 'lift',
      ratio: 'portrait',
      backdrop: 'game',
      background: null,
      bgDim: 0,
      bgBlur: 0,
      sidebar: 'left',
    },
  },
  verre: {
    name: t('Glass'),
    text: t('Translucent panels floating over the artwork.'),
    set: {
      theme: 'lagon',
      titleFont: 'Onest',
      bodyFont: 'Onest',
      radius: 18,
      cardWidth: 180,
      gap: 20,
      hover: 'glow',
      ratio: 'portrait',
      backdrop: 'game',
      background: null,
      bgDim: 25,
      bgBlur: 6,
      sidebar: 'left',
    },
  },
  galerie: {
    name: t('Gallery'),
    text: t('Bright and airy, large covers, and one window per game.'),
    set: {
      theme: 'craie',
      titleFont: 'Bricolage Grotesque',
      bodyFont: 'Onest',
      radius: 20,
      cardWidth: 216,
      gap: 28,
      hover: 'lift',
      ratio: 'portrait',
      backdrop: 'none',
      background: null,
      bgDim: 0,
      bgBlur: 0,
      sidebar: 'left',
    },
  },
};
// Chaque design garde ses propres modifications : on les range en le quittant, on les retrouve en y revenant.
// Tout ce que règlent les pages « Apparence » est dedans ; ce qui n'y est pas est commun à tous les designs.
const SAME_START = {
  view: 'grid',
  showTitles: true,
  showSource: true,
  showHero: true,
  showClock: true,
  hourCycle: 'h23',
  music: true,
  uiScale: 100,
  animations: true,
  sidebarWidth: null,
  detailWidth: null,
};
const originalLook = (design) => ({ ...SAME_START, ...DESIGNS[design].set, colors: {} });
const currentLook = (s) => Object.fromEntries(Object.keys(originalLook('cinema')).map((k) => [k, s[k]]));
const isCustomized = (s) => !!DESIGNS[s.design] && JSON.stringify(currentLook(s)) !== JSON.stringify(originalLook(s.design));
const switchDesign = (s, design) => ({
  ...originalLook(design),
  ...s.looks[design],
  looks: { ...s.looks, [s.design]: currentLook(s) },
  design,
});

const THEMES = {
  nuit: { name: t('Night'), bg: '#07090f', surface: '#161a28', text: '#f5f6fa', accent: '#ffffff' },
  lagon: { name: t('Lagoon'), bg: '#06191f', surface: '#0f2d36', text: '#eefafa', accent: '#4be3c1' },
  craie: { name: t('Chalk'), bg: '#f3f4f7', surface: '#ffffff', text: '#12141c', accent: '#2f5bff' },
  braise: { name: t('Ember'), bg: '#1a0b0c', surface: '#331718', text: '#fff1ec', accent: '#ff6a3d' },
  foret: { name: t('Forest'), bg: '#0c1a12', surface: '#183023', text: '#eef6ea', accent: '#c8ea5a' },
  prune: { name: t('Plum'), bg: '#190f1f', surface: '#2f1e39', text: '#f8ecf6', accent: '#ff9cc4' },
  ambre: { name: t('Amber'), bg: '#17120a', surface: '#2e2514', text: '#fdf4dc', accent: '#ffc03d' },
  sable: { name: t('Sand'), bg: '#eadfce', surface: '#f8f1e5', text: '#2a2018', accent: '#c0431c' },
};
const FONTS = [
  'Onest',
  'Unbounded',
  'Bricolage Grotesque',
  'Bahnschrift',
  'Segoe UI',
  'Arial',
  'Candara',
  'Constantia',
  'Corbel',
  'Cambria',
  'Consolas',
  'Franklin Gothic Medium',
  'Georgia',
  'Impact',
  'Palatino Linotype',
  'Trebuchet MS',
  'Verdana',
];
const SOURCES = {
  steam: 'Steam',
  epic: 'Epic Games',
  gog: 'GOG',
  ubisoft: 'Ubisoft',
  riot: 'Riot',
  xbox: 'Xbox',
  battlenet: 'Battle.net',
  ea: 'EA',
  rockstar: 'Rockstar',
  disk: t('Found on disk'),
  manual: t('Added by hand'),
  autre: t('Other'),
};
// Tracés 24 x 24
const ICONS = {
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke-linejoin="round"/>',
  music: '<path d="M9 18V5.500l10-2V16"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
  pause: '<path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" fill="currentColor" stroke="none"/>',
  previous: '<path d="M18.500 6v12L9 12z" fill="currentColor" stroke-linejoin="round"/><path d="M6 6v12"/>',
  next: '<path d="M5.500 6v12L15 12z" fill="currentColor" stroke-linejoin="round"/><path d="M18 6v12"/>',
  shuffle:
    '<path d="M3.500 7h3.500c5 0 5 10 10 10h3M3.500 17h3.500c2 0 3.200-1.600 4.200-3.500M13 10c1-1.700 2.200-3 4-3h3M17.500 4l3 3-3 3M17.500 14l3 3-3 3"/>',
  repeat: '<path d="M4 11V9.500A3.500 3.500 0 0 1 7.500 6H20M17 3l3 3-3 3M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H4M7 21l-3-3 3-3"/>',
  repeatOne:
    '<path d="M4 11V9.500A3.500 3.500 0 0 1 7.500 6H20M17 3l3 3-3 3M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H4M7 21l-3-3 3-3M10.800 10.800l1.700-1v5"/>',
  bag: '<path d="M5.500 8.500h13l1 11.500h-15z" stroke-linejoin="round"/><path d="M8.500 11V7.500a3.500 3.500 0 0 1 7 0V11"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.500 15.400 12 20 12 20z"/>',
  sliders: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.700"/><circle cx="8" cy="16" r="2.700"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.600-5.900M20 3.500V8h-4.500"/>',
  folder: '<path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  grid: '<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>',
  order: '<path d="M8 4.500v15M4.500 16L8 19.500 11.500 16M16 19.500v-15M12.500 8L16 4.500 19.500 8"/>',
  download: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  down: '<path d="M6.500 9.500l5.500 5.500 5.500-5.500"/>',
  letters:
    '<path d="M3 18.500L7.750 5.500 12.500 18.500M4.700 14h6.100"/><circle cx="17.500" cy="15.500" r="3"/><path d="M20.500 12.500v6"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  box: '<path d="M4 8.500h16v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM3.500 4.500h17v4h-17zM10 12.500h4"/>',
  screen: '<rect x="3.500" y="4.500" width="17" height="11.500" rx="2"/><path d="M9 20h6M12 16v4"/>',
  palette:
    '<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.500 0 2-1 1.600-2.200-.5-1.500.4-2.800 1.900-2.800h2.300c1.600 0 2.700-1.200 2.700-3.200C20.500 7.200 16.700 3.500 12 3.500z"/><path d="M8 12.500v.01M9.500 8.300v.01M14.500 8.300v.01"/>',
  image:
    '<rect x="3.500" y="4.500" width="17" height="15" rx="2"/><circle cx="8.800" cy="9.500" r="1.400"/><path d="M4 17l5-4.500 3 2.500 3.500-3.500 4.500 4"/>',
  layout: '<rect x="3.500" y="4.500" width="17" height="15" rx="2"/><path d="M3.500 9h17M9 9v10.500"/>',
  pad: '<path d="M8 7h8c3 0 4.500 3.500 4.800 7.500.2 2.800-2.500 3.700-4 1.700L15.500 14.500h-7l-1.300 1.700c-1.500 2-4.200 1.100-4-1.700C3.500 10.500 5 7 8 7z"/><path d="M8.500 9.500v2.500M7.250 10.750h2.500M15.500 10.750v.01"/>',
  power: '<path d="M12 4v7.500M7.300 7a7.300 7.300 0 1 0 9.400 0"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>',
  code: '<path d="M8.500 7.500L4 12l4.500 4.500M15.500 7.500L20 12l-4.500 4.500"/>',
  list: '<path d="M4 6.500h16M4 12h16M4 17.500h16"/>',
};
