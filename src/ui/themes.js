'use strict';
const THEMES = {
  basalte: { name: 'Basalte', bg: '#1d2022', surface: '#282c2f', text: '#e9e6df', accent: '#f0553a' },
  obsidienne: { name: 'Obsidienne', bg: '#000000', surface: '#141414', text: '#f2f2f2', accent: '#e8e8e8' },
  abysse: { name: 'Abysse', bg: '#0b1f2a', surface: '#13313f', text: '#dcebf0', accent: '#45c4b0' },
  mousse: { name: 'Mousse', bg: '#1a231c', surface: '#27342b', text: '#e6ebdc', accent: '#c9d66b' },
  prune: { name: 'Prune', bg: '#241a26', surface: '#352739', text: '#f0e4ec', accent: '#f29bb5' },
  cathode: { name: 'Cathode', bg: '#14160f', surface: '#20241a', text: '#e9e2b8', accent: '#ffb52e' },
  gres: { name: 'Grès', bg: '#ddd4c5', surface: '#efe9dd', text: '#2a2622', accent: '#a83c1c' },
  glacier: { name: 'Glacier', bg: '#d6e1e6', surface: '#eff5f7', text: '#1a2930', accent: '#17648f' },
};
const FONTS = ['Bahnschrift', 'Segoe UI', 'Arial', 'Candara', 'Constantia', 'Corbel', 'Cambria', 'Consolas', 'Franklin Gothic Medium', 'Georgia', 'Impact', 'Palatino Linotype', 'Sitka Text', 'Tahoma', 'Trebuchet MS', 'Verdana'];
const SOURCES = { steam: 'Steam', epic: 'Epic Games', gog: 'GOG', ubisoft: 'Ubisoft', riot: 'Riot', xbox: 'Xbox', battlenet: 'Battle.net', ea: 'EA', rockstar: 'Rockstar', disk: 'Trouvé sur le disque', manual: 'Ajouté à la main', autre: 'Autre' };
