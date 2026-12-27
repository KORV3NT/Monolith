'use strict';
// Données de l'utilisateur, dans un seul fichier JSON écrit de façon atomique.
// `games` = résultat du scan (remplaçable) ; `edits` = choix de l'utilisateur (jamais écrasés par un scan).
const fs = require('node:fs');
const path = require('node:path');
const { t } = require('./i18n');

const DEFAULT_SETTINGS = {
  language: 'en',
  design: 'cinema',
  theme: 'nuit',
  colors: {},
  looks: {}, // apparence retenue pour chaque design
  titleFont: 'Unbounded',
  bodyFont: 'Onest',
  uiScale: 100,
  view: 'grid',
  ratio: 'portrait',
  cardWidth: 170,
  gap: 18,
  radius: 14,
  showTitles: true,
  showSource: true,
  hover: 'lift',
  sidebar: 'left',
  sidebarWidth: null, // largeurs choisies à la souris ; null : automatique
  detailWidth: null,
  showHero: true,
  showClock: true,
  hourCycle: 'h23', // ou h12
  music: true,
  foldersFirst: true,
  backdrop: 'game', // game, image ou none ; `background` est l'image de l'utilisateur
  background: null,
  bgBlur: 0,
  bgDim: 0,
  animations: true,
  customCss: '',
  sort: 'title',
  sortDir: 1,
  sorts: {},
  collapsed: [],
  onLaunch: 'minimize',
  restoreAfter: true,
  closeToTray: false,
  autostart: false,
  startFullscreen: false,
  shortcut: '',
  onlineArt: true,
  scanOnStart: true,
  ownedGames: true,
  show: 'installed',
  removable: false,
  scanPaths: [],
  excluded: [],
  updates: true,
  setupDone: false,
};
// Réglages communs à tous les designs jusqu'à la version 1 des données, propres à chacun depuis.
const ONCE_SHARED = [
  'view',
  'showTitles',
  'showSource',
  'showHero',
  'showClock',
  'music',
  'uiScale',
  'animations',
  'sidebarWidth',
  'detailWidth',
];
const EMPTY = {
  version: 2,
  settings: {},
  games: [],
  manual: [],
  edits: {},
  folders: [],
  stats: {},
  epicSessions: {},
  rockstarSessions: {},
  owned: [],
  ownedInfo: {},
  meta: {},
  sizes: {},
  steamKey: null,
  steamDir: null,
  lastScan: null,
};

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'monolith.json');
    fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
    this.data = this.read();
  }

  read() {
    for (const f of [this.file, `${this.file}.bak`]) {
      try {
        return this.sanitize(JSON.parse(fs.readFileSync(f, 'utf8')));
      } catch {
        /* essai suivant */
      }
    }
    return this.sanitize({});
  }

  sanitize(d) {
    const arr = (x) => (Array.isArray(x) ? x : []);
    // Réglages d'avant les nouveaux designs : l'ancienne apparence est abandonnée, le reste est gardé.
    if (d.settings && !d.settings.design)
      for (const k of ['theme', 'colors', 'titleFont', 'bodyFont', 'cardWidth', 'gap', 'radius', 'bgBlur', 'bgDim']) delete d.settings[k];
    const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    const settings = obj(d.settings);
    settings.looks = obj(settings.looks);
    // Le fond était commun à tous les designs, et sans effet en Galerie : chacun a maintenant le sien.
    if (d.settings && !settings.backdrop) {
      const { gameBackdrop = true, background = null } = settings;
      const shown = gameBackdrop ? 'game' : background ? 'image' : 'none';
      const own = (design) => ({ backdrop: design === 'galerie' ? 'none' : shown, background });
      Object.assign(settings, own(settings.design));
      for (const [design, look] of Object.entries(settings.looks)) settings.looks[design] = { ...look, ...own(design) };
      delete settings.gameBackdrop;
    }
    // Chaque design part de ce qu'on y voyait déjà : rien ne change à l'écran le jour de la mise à jour.
    if (d.settings && !(d.version >= 2)) {
      const shared = Object.fromEntries(ONCE_SHARED.filter((k) => k in settings).map((k) => [k, settings[k]]));
      for (const design of ['cinema', 'verre', 'galerie']) settings.looks[design] = { ...shared, ...settings.looks[design] };
    }
    return {
      ...structuredClone(EMPTY),
      lastScan: d.lastScan || null,
      // Une bibliothèque d'avant l'assistant n'a pas à le subir, et reste en français, seule langue d'alors.
      settings: { ...structuredClone(DEFAULT_SETTINGS), ...(d.settings ? { setupDone: true, language: 'fr' } : {}), ...settings },
      games: arr(d.games),
      manual: arr(d.manual),
      owned: arr(d.owned),
      ownedInfo: obj(d.ownedInfo),
      meta: obj(d.meta),
      sizes: obj(d.sizes),
      steamKey: typeof d.steamKey === 'string' ? d.steamKey : null,
      folders: arr(d.folders),
      edits: obj(d.edits),
      stats: obj(d.stats),
      epicSessions: obj(d.epicSessions),
      rockstarSessions: obj(d.rockstarSessions),
      steamDir: d.steamDir || null,
    };
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }

  flush() {
    clearTimeout(this.timer);
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`);
    fs.renameSync(tmp, this.file);
  }

  game(id) {
    const base =
      this.data.games.find((g) => g.id === id) || this.data.manual.find((g) => g.id === id) || this.data.owned.find((g) => g.id === id);
    return base ? { ...base, ...(this.data.edits[id] || {}) } : null;
  }

  edit(ids, patch) {
    for (const id of ids) {
      const e = { ...(this.data.edits[id] || {}), ...patch };
      for (const k of Object.keys(e)) if (e[k] === null || e[k] === undefined) delete e[k];
      if (Object.keys(e).length) this.data.edits[id] = e;
      else delete this.data.edits[id];
    }
    this.save();
  }

  // Un jeu peut changer d'identifiant (nouveau launcher, jeu reconnu autrement) : ses réglages et son temps le suivent.
  transfer(from, to) {
    const { edits, stats } = this.data;
    if (edits[from]) {
      edits[to] = { ...edits[from], ...edits[to] };
      delete edits[from];
    }
    if (stats[from]) {
      const a = stats[from],
        b = (stats[to] ||= {});
      // Sans total de lanceur jusqu'ici, ces parties se comparent au total actuel du nouveau.
      const base = a.launcher ? 0 : b.launcher?.seconds || 0;
      b.pending = [
        ...(b.pending || []),
        ...(a.pending || []).map((p) => (typeof p === 'number' ? { s: p, base } : { ...p, base: Math.max(p.base, base) })),
      ];
      b.last = Math.max(a.last || 0, b.last || 0) || null;
      if (a.launcher && !b.launcher) b.launcher = a.launcher;
      delete stats[from];
    }
  }

  saveFolder({ id, name, parent = null, color = null }) {
    const folders = this.data.folders;
    // Un dossier ne peut pas être rangé dans lui-même ni dans un de ses sous-dossiers.
    for (let p = parent; p; p = folders.find((f) => f.id === p)?.parent) if (p === id) return null;
    const existing = folders.find((f) => f.id === id);
    const next = {
      id: id || `f-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: String(name).trim().slice(0, 80) || t('Untitled'),
      parent,
      color,
    };
    if (existing) Object.assign(existing, next);
    else folders.push(next);
    this.save();
    return next;
  }

  // Le contenu remonte dans le dossier parent : supprimer un dossier ne perd jamais de jeu.
  deleteFolder(id) {
    const folder = this.data.folders.find((f) => f.id === id);
    if (!folder) return;
    for (const f of this.data.folders) if (f.parent === id) f.parent = folder.parent || null;
    for (const [gid, e] of Object.entries(this.data.edits)) if (e.folder === id) this.edit([gid], { folder: folder.parent || null });
    this.data.folders = this.data.folders.filter((f) => f.id !== id);
    this.save();
  }
}

module.exports = { Store, DEFAULT_SETTINGS, ONCE_SHARED };
