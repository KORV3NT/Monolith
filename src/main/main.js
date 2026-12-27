'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage, globalShortcut, net, safeStorage } = require('electron');
const { Worker } = require('node:worker_threads');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { t, setLanguage, strings, LANGUAGES } = require('./i18n');
const { Store } = require('./store');
const { Launcher, gameRunning } = require('./launcher');
const { findArt, findMeta } = require('./art');
const { shopLinks } = require('./shop');
const { registered, uninstallPlan, runUninstaller, witness, isGone } = require('./uninstall');
const { findUpdate, downloadSetup, PAGE } = require('./updater');
const { Music } = require('./music');
const { readHistory, applyLauncher } = require('./history');
const { prettyTitle, idFor } = require('./scanner');
const { systemInfo } = require('./system-info');
const { pickExe, norm } = require('./exe-picker');
const { epicOwned, gogOwned, steamOwned, validKey } = require('./library');

// Dossier de données séparé pour les essais.
if (process.env.MONOLITH_DATA) app.setPath('userData', process.env.MONOLITH_DATA);

let metaBusy = false,
  sizeWorker = null;
let win,
  store,
  launcher,
  tray,
  scanWorker,
  artBusy = false,
  quitting = false;
const ICON = path.join(__dirname, '..', 'ui', 'icon.png');
const send = (e) => {
  if (win && !win.isDestroyed()) win.webContents.send('event', e);
};
// La clé Steam ne quitte jamais ce processus : l'interface sait seulement si elle existe.
const withoutKey = ({ steamKey, ...data }) => data;
const state = () => ({
  ...withoutKey(store.data),
  hasSteamKey: !!store.data.steamKey,
  running: [...launcher.sessions.keys()],
  scanning: !!scanWorker,
  version: app.getVersion(),
  update,
  justUpdated,
});
const pushState = () => send({ type: 'state', state: state() });

function show() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// Musique en cours : suivie seulement quand la fenêtre est à l'écran, pour ne rien prendre aux jeux.
const music = new Music((current) => send({ type: 'music', current }));
function followMusic() {
  const s = store.data.settings;
  if (s.music && s.setupDone && win.isVisible() && !win.isMinimized()) music.start();
  else music.stop();
}

function createWindow() {
  const s = store.data.settings;
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 820,
    minHeight: 560,
    frame: false,
    backgroundColor: '#1b1e20',
    icon: ICON,
    show: false,
    fullscreen: !!s.startFullscreen,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (_e, i) => {
    if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen());
    if (i.type === 'keyDown' && i.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
  win.on('focus', () => importHistory());
  for (const e of ['show', 'hide', 'minimize', 'restore']) win.on(e, followMusic);
  win.on('close', (e) => {
    if (!quitting && store.data.settings.closeToTray) {
      e.preventDefault();
      win.hide();
    }
  });
}

function applySystemSettings() {
  const s = store.data.settings;
  if (app.isPackaged && !process.env.MONOLITH_DATA) app.setLoginItemSettings({ openAtLogin: !!s.autostart });
  globalShortcut.unregisterAll();
  let ok = true;
  if (s.shortcut) {
    try {
      ok = globalShortcut.register(s.shortcut, () => (win.isVisible() && win.isFocused() ? win.minimize() : show()));
    } catch {
      ok = false;
    }
  }
  return ok;
}

function buildTrayMenu() {
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('Open Monolith'), click: show },
      { type: 'separator' },
      {
        label: t('Quit'),
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

// ---------- Mises à jour ----------

const DAY = 864e5;
// { version, notes, setup, startup, phase, progress, error } ; phase : available, downloading, ready ou installing
let update = null;
let downloading = false,
  setupFile = null,
  checkedAt = 0;
let justUpdated = process.argv.includes('--updated');
const updateDir = () => path.join(store.dir, 'update');
// Seule une version installée peut se remplacer elle-même : la version portable renvoie à la page de téléchargement.
const installed = () => app.isPackaged && fs.existsSync(path.join(path.dirname(app.getPath('exe')), 'Uninstall Monolith.exe'));
function setUpdate(patch) {
  update = patch && { ...update, ...patch };
  send({ type: 'update', update });
}

// atStart : au démarrage, l'annonce s'affiche au centre, sauf si un jeu tourne ou si la réponse tarde trop.
async function checkUpdate(atStart = false) {
  if (downloading || setupFile) return update;
  const asked = (checkedAt = Date.now());
  const found = await findUpdate(webFetch, app.getVersion());
  if (found && !installed()) found.setup = null;
  const startup =
    !!found?.setup && atStart && !(await gameRunning(store.data.games)) && Date.now() - asked < 8000 && !launcher.sessions.size;
  if (downloading || setupFile) return update;
  update = null;
  setUpdate(found && { ...found, startup, phase: 'available' });
  return update;
}

// Au démarrage puis une fois par jour, et jamais avant la fin de l'assistant. Un échec reste silencieux.
function autoCheck(atStart) {
  const s = store.data.settings;
  if (app.isPackaged && s.updates && s.setupDone && Date.now() - checkedAt > DAY) checkUpdate(atStart).catch(() => {});
}

function installUpdate() {
  // Reprend toute seule à la fermeture du jeu.
  if (launcher.sessions.size) return setUpdate({ phase: 'ready', error: null });
  setUpdate({ phase: 'installing', error: null });
  const forAll = app
    .getPath('exe')
    .toLowerCase()
    .startsWith(`${String(process.env.ProgramFiles).toLowerCase()}\\`);
  // L'installateur attend la fermeture de Monolith, montre sa progression, puis le rouvre (voir build/installer.nsh).
  const child = spawn(setupFile, ['--updated', forAll ? '/allusers' : '/currentuser'], {
    cwd: path.dirname(setupFile),
    detached: true,
    stdio: 'ignore',
  });
  child.once('spawn', () => {
    child.unref();
    quitting = true;
    app.quit();
  });
  child.once('error', () => {
    setupFile = null;
    setUpdate({ phase: 'available', error: t('Windows refused to start the installer. Try again, or download it yourself.') });
  });
}

// ---------- Temps de jeu des lanceurs ----------

let historyAt = 0;
const bases = new Map(); // total du lanceur au moment où chaque partie a commencé
function importHistory(force) {
  if (!force && Date.now() - historyAt < 60000) return;
  historyAt = Date.now();
  const found = readHistory({
    steamDir: store.data.steamDir,
    epicKnown: store.data.epicSessions,
    rockstarKnown: store.data.rockstarSessions,
    games: store.data.games,
    documents: app.getPath('documents'),
  });
  for (const g of store.data.games) if (found[g.id]) applyLauncher((store.data.stats[g.id] ||= {}), found[g.id]);
  for (const g of store.data.owned) {
    const a = found[g.id],
      b = g.played;
    if (a || b?.seconds || b?.last)
      applyLauncher((store.data.stats[g.id] ||= {}), {
        seconds: Math.max(a?.seconds || 0, b?.seconds || 0),
        last: Math.max(a?.last || 0, b?.last || 0),
      });
  }
  store.save();
  pushState();
}

// ---------- Jeux possédés, non installés ----------

// Adresse de remplacement réservée aux essais, ignorée par l'exécutable.
const STEAM_API = (!app.isPackaged && process.env.MONOLITH_STEAM_API) || undefined;
// Rien ne part sur internet avant que l'utilisateur ait pu refuser dans l'assistant.
const online = () => store.data.settings.onlineArt && store.data.settings.setupDone;
const webFetch = (u, o) => net.fetch(u, { ...o, credentials: 'omit' });
const steamKey = () => {
  try {
    return store.data.steamKey && safeStorage.decryptString(Buffer.from(store.data.steamKey, 'base64'));
  } catch {
    return null;
  }
};

async function refreshOwned(freshSteam) {
  const { data } = store,
    info = {},
    lists = {};
  if (data.settings.ownedGames) {
    // Une source illisible garde sa dernière liste connue.
    const keep = (source) => data.owned.filter((g) => g.source === source);
    for (const [source, read] of [
      ['epic', epicOwned],
      ['gog', gogOwned],
    ]) {
      try {
        lists[source] = await read();
        info[source] = { total: lists[source].length };
      } catch {
        lists[source] = keep(source);
        info[source] = { total: data.ownedInfo[source]?.total || 0, error: t('Library unreadable for now.') };
      }
    }
    const key = freshSteam ? null : steamKey();
    if (freshSteam || key) {
      try {
        lists.steam = freshSteam || (await steamOwned(webFetch, { key, steamDir: data.steamDir, api: STEAM_API }));
        info.steam = { total: lists.steam.length };
      } catch (e) {
        lists.steam = keep('steam');
        info.steam = { total: data.ownedInfo.steam?.total || 0, error: e.message };
      }
    } else if (data.steamKey) {
      lists.steam = keep('steam');
      info.steam = { total: data.ownedInfo.steam?.total || 0, error: t('Key unreadable on this PC. Enter it again.') };
    }
  }
  // Un jeu déjà installé, même par un autre launcher, n'a pas à être proposé à l'installation.
  const ids = new Set(data.games.map((g) => g.id)),
    titles = new Set(data.games.filter((g) => g.kind !== 'tool').map((g) => norm(g.title)));
  const old = new Map(data.owned.map((g) => [g.id, g])),
    out = new Map();
  for (const g of Object.values(lists).flat()) {
    if (ids.has(g.id) || out.has(g.id) || titles.has(norm(g.title))) continue;
    const before = old.get(g.id);
    out.set(g.id, {
      ...g,
      kind: 'game',
      art: mergeArt(before?.art, g.art),
      artTried: before?.artTried,
      artVersion: before?.artVersion,
      addedAt: before?.addedAt || Date.now(),
    });
  }
  data.owned = [...out.values()];
  data.ownedInfo = info;
  importHistory(true);
}

// ---------- Désinstallation ----------

// Jeux dont la désinstallation est ouverte : on attend que leurs fichiers aient vraiment disparu.
const leaving = new Map();
let leavingTimer = null;
function watchLeaving(game) {
  const file = witness(game);
  // Un dossier protégé par Windows paraît absent : le prochain scan fera foi.
  if (!file || !fs.existsSync(file)) return;
  leaving.set(game.id, { title: game.title, file, until: Date.now() + 2 * 36e5 });
  leavingTimer ??= setInterval(checkLeaving, 4000);
}
function checkLeaving() {
  let changed = false;
  for (const [id, { title, file, until }] of leaving) {
    const gone = isGone(file);
    if (gone) {
      // Ses réglages et son temps de jeu restent, au cas où il serait réinstallé.
      for (const k of ['games', 'manual']) store.data[k] = store.data[k].filter((g) => g.id !== id);
      send({ type: 'uninstalled', id, title });
      changed = true;
    }
    if (gone || Date.now() > until) leaving.delete(id);
  }
  if (!leaving.size) {
    clearInterval(leavingTimer);
    leavingTimer = null;
  }
  if (!changed) return;
  store.save();
  pushState();
  // Il rejoint les jeux possédés mais non installés.
  refreshOwned()
    .catch(() => {})
    .then(() => fetchMissingArt());
}

// ---------- Scan ----------

function startScan() {
  if (scanWorker) return;
  const s = store.data.settings;
  scanWorker = new Worker(path.join(__dirname, 'scanner.js'), {
    workerData: { monolithScan: true, options: { removable: s.removable, paths: s.scanPaths, excluded: s.excluded } },
  });
  const old = new Map(store.data.games.map((g) => [g.id, g]));
  const finish = (e) => {
    if (!scanWorker) return;
    scanWorker = null;
    send(e);
    pushState();
  };
  scanWorker.on('message', (m) => {
    if (m.type === 'done') {
      const { games, drives, cancelled } = m.result;
      for (const g of games) {
        const before = old.get(g.id);
        g.artTried = before?.artTried;
        g.artVersion = before?.artVersion;
        g.art = mergeArt(before?.art, g.art);
        if (g.source === 'epic' && g.artVersion !== ART_VERSION && g.art.titled) {
          delete g.art.hero;
          delete g.art.titled;
        } // ancienne bannière avec logo incrusté
      }
      const found = new Set(games.map((g) => g.id));
      const present = new Set(drives.map((d) => d.id.toLowerCase()));
      // Scan interrompu ou disque débranché : on garde les jeux déjà connus.
      const kept = [...old.values()].filter(
        (g) => !found.has(g.id) && (cancelled || !present.has(String(g.root).slice(0, 2).toLowerCase())),
      );
      const byRoot = new Map([...old.values()].filter((g) => !found.has(g.id)).map((g) => [String(g.root).toLowerCase(), g]));
      const renamed = new Set();
      for (const g of games) {
        const before = !old.has(g.id) && byRoot.get(String(g.root).toLowerCase());
        if (before) {
          store.transfer(before.id, g.id);
          renamed.add(g.id);
        }
      }
      const added = games.filter((g) => !old.has(g.id) && !renamed.has(g.id));
      const now = Date.now();
      for (const g of games) g.addedAt = old.get(g.id)?.addedAt || now;
      store.data.games = [...games, ...kept];
      store.data.lastScan = now;
      store.data.steamDir = m.result.steam;
      for (const g of [...store.data.games, ...store.data.manual]) {
        const root = `${String(g.root).toLowerCase()}\\`;
        g.winLast = Math.max(0, ...m.result.runs.filter((r) => r.path.startsWith(root)).map((r) => r.last)) || null;
      }
      importHistory(true);
      store.save();
      measureSizes();
      refreshOwned()
        .catch(() => {})
        .then(() => {
          fetchMissingArt();
          fetchMeta();
        });
      finish({
        type: 'scan-done',
        total: games.length,
        added: added.length,
        first: old.size === 0,
        ms: m.result.ms,
        errors: m.result.errors,
        cancelled,
      });
    } else if (m.type === 'error') finish({ type: 'scan-error', message: m.message });
    else send(m);
  });
  scanWorker.on('error', (e) => finish({ type: 'scan-error', message: e.message }));
  // Arrêt sans réponse : le bouton Scanner ne doit pas rester bloqué.
  const worker = scanWorker;
  systemInfo().then(
    (info) => worker.postMessage({ info }),
    (e) => worker.postMessage({ failed: e.message }),
  );
  worker.on('exit', (code) => scanWorker === worker && finish({ type: 'scan-error', message: String(code) }));
  send({ type: 'scan-start' });
}

const ART_VERSION = 3; // à augmenter pour relancer la recherche d'images de tous les jeux

function mergeArt(previous = {}, fresh = {}) {
  const out = { ...previous };
  for (const [k, v] of Object.entries(fresh || {})) if (v) out[k] = v;
  for (const k of Object.keys(out)) if (k !== 'titled' && (!out[k] || !fs.existsSync(out[k]))) delete out[k];
  if (!out.hero) delete out.titled;
  return out;
}

async function fetchMissingArt(force = false) {
  if (artBusy || !online()) return;
  artBusy = true;
  try {
    const week = 7 * 864e5;
    const missing = new Set(store.data.owned.map((g) => g.id));
    const todo = [...store.data.games, ...store.data.manual, ...store.data.owned].filter(
      (g) =>
        g.kind !== 'tool' &&
        (!g.art?.cover || (!missing.has(g.id) && (!g.art?.hero || !g.art?.logo))) &&
        (force || !g.artTried || g.artVersion !== ART_VERSION || Date.now() - g.artTried > week),
    );
    for (const g of todo) {
      await artOf(g, { coverOnly: missing.has(g.id) });
    }
  } finally {
    artBusy = false;
  }
}

async function artOf(g, options) {
  const title = store.data.edits[g.id]?.title || g.title;
  const art = await findArt(webFetch, { ...g, title }, path.join(store.dir, 'images'), options).catch(() => null);
  const live = [...store.data.games, ...store.data.manual, ...store.data.owned].find((x) => x.id === g.id);
  if (!live) return;
  if (art) live.art = { ...live.art, ...art };
  live.artTried = Date.now();
  live.artVersion = ART_VERSION;
  store.save();
  send({ type: 'art', id: g.id, art: live.art });
}

// ---------- Informations servant au tri ----------

async function fetchMeta() {
  if (metaBusy || !online()) return;
  metaBusy = true;
  try {
    const { meta } = store.data,
      month = 30 * DAY;
    const todo = [...store.data.games, ...store.data.manual, ...store.data.owned].filter(
      (g) => g.kind !== 'tool' && (!meta[g.id] || (!meta[g.id].released && Date.now() - meta[g.id].at > month)),
    );
    let done = 0,
      failures = 0;
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        while (todo.length && failures < 5) {
          const g = todo.shift();
          try {
            store.data.meta[g.id] = {
              ...(await findMeta(webFetch, { ...g, title: store.data.edits[g.id]?.title || g.title })),
              at: Date.now(),
            };
          } catch {
            failures++;
            continue;
          }
          if (++done % 50 === 0) pushState();
        }
      }),
    );
    if (done) {
      store.save();
      pushState();
    }
  } finally {
    metaBusy = false;
  }
}

// Steam connaît déjà la taille de ses jeux ; les autres sont mesurés une fois par semaine.
function measureSizes() {
  const { games, manual, sizes } = store.data,
    now = Date.now();
  for (const g of games) if (g.bytes) sizes[g.id] = { bytes: g.bytes, at: now };
  if (sizeWorker) return;
  const todo = [...games, ...manual]
    .filter((g) => !g.bytes && g.root && path.dirname(g.root) !== g.root && !(sizes[g.id] && now - sizes[g.id].at < 7 * DAY))
    .map(({ id, root }) => ({ id, root }));
  if (!todo.length) return;
  sizeWorker = new Worker(path.join(__dirname, 'sizes.js'), { workerData: { monolithSizes: todo } });
  sizeWorker.on('message', ({ id, bytes }) => {
    store.data.sizes[id] = { bytes, at: Date.now() };
  });
  sizeWorker.on('error', () => {});
  sizeWorker.on('exit', () => {
    sizeWorker = null;
    store.save();
    pushState();
  });
}

// ---------- Ajout manuel ----------

async function addPath(p) {
  let exe = path.normalize(p);
  let args = '',
    cwd = null;
  let title = path.basename(exe, path.extname(exe));
  if (/\.lnk$/i.test(exe)) {
    const l = shell.readShortcutLink(exe);
    exe = l.target;
    args = l.args || '';
    cwd = l.cwd || null;
  }
  const stat = await fsp.stat(exe).catch(() => null);
  if (!stat) return null;
  let root = path.dirname(exe),
    candidates = [exe],
    procNames = [];
  if (stat.isDirectory()) {
    root = exe;
    title = path.basename(root);
    const r = await pickExe(root, [title]);
    if (!r.exe) return null;
    ({ exe, candidates, procNames } = r);
  } else if (!/\.(exe|bat|cmd)$/i.test(exe)) return null;
  const known = [...store.data.games, ...store.data.manual].find((g) => (g.exe || '').toLowerCase() === exe.toLowerCase() && !args);
  if (known) {
    store.edit([known.id], { hidden: null, confirmed: true });
    return known.id;
  }
  const game = {
    id: idFor('manual', `${exe}|${args}`),
    source: 'manual',
    kind: 'game',
    confidence: 'high',
    title: prettyTitle(title, true),
    root,
    exe,
    args,
    cwd,
    candidates,
    procNames,
    uri: null,
    art: {},
    addedAt: Date.now(),
  };
  if (!store.data.manual.some((g) => g.id === game.id)) store.data.manual.push(game);
  return game.id;
}

async function addPaths(paths, folder = null) {
  const ids = [];
  for (const p of paths) {
    const id = await addPath(p).catch(() => null);
    if (id) ids.push(id);
  }
  if (folder) store.edit(ids, { folder });
  store.save();
  pushState();
  fetchMissingArt();
  fetchMeta();
  measureSizes();
  return { ids, rejected: paths.length - ids.length };
}

// ---------- Communication avec l'interface ----------

const EDITABLE = [
  'title',
  'folder',
  'favorite',
  'hidden',
  'confirmed',
  'exeOverride',
  'args',
  'cwd',
  'admin',
  'launchMode',
  'cover',
  'hero',
  'notes',
  'tags',
  'extraHours',
  'color',
];
const pick = async (options) => {
  const r = await dialog.showOpenDialog(win, options);
  return r.canceled ? [] : r.filePaths;
};

const handlers = {
  state,
  scan: () => startScan(),
  cancelScan: () => scanWorker?.postMessage('cancel'),
  async launch(id, mode) {
    const g = store.game(id);
    if (!g) return { error: t('Game not found.') };
    bases.set(id, store.data.stats[id]?.launcher?.seconds || 0);
    const own = store.data.edits[id] || {};
    let used;
    // Des options personnelles ne passent pas par un launcher : elles imposent le lancement direct.
    try {
      used = await launcher.launch({ ...g, custom: !!(own.args || own.admin || own.exeOverride) }, mode);
    } catch (e) {
      return { error: e.message };
    }
    (store.data.stats[id] ||= {}).last = Date.now();
    store.save();
    pushState();
    const how = store.data.settings.onLaunch;
    if (how === 'minimize') win.minimize();
    else if (how === 'tray') win.hide();
    return { used };
  },
  stopTracking: (id) => launcher.sessions.get(id)?.stop(),
  saveSettings(patch) {
    Object.assign(store.data.settings, patch);
    store.save();
    const system = ['autostart', 'shortcut'].some((k) => k in patch);
    if (patch.updates || patch.setupDone) autoCheck();
    if ('music' in patch || patch.setupDone) followMusic();
    if (patch.onlineArt || patch.setupDone) {
      fetchMissingArt();
      fetchMeta();
    }
    if ('ownedGames' in patch)
      refreshOwned()
        .catch(() => {})
        .then(() => fetchMissingArt());
    return system ? applySystemSettings() : true;
  },
  edit(ids, patch) {
    store.edit(ids, Object.fromEntries(Object.entries(patch).filter(([k]) => EDITABLE.includes(k))));
    pushState();
  },
  saveFolder(f) {
    const r = store.saveFolder(f);
    pushState();
    return r;
  },
  deleteFolder(id) {
    store.deleteFolder(id);
    pushState();
  },
  async addGames(kind, folder) {
    const paths = await pick(
      kind === 'folder'
        ? { title: t('Choose the game folder'), properties: ['openDirectory', 'multiSelections'] }
        : {
            title: t('Choose one or more games'),
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: t('Games and shortcuts'), extensions: ['exe', 'lnk', 'bat', 'cmd'] }],
          },
    );
    return paths.length ? addPaths(paths, folder) : null;
  },
  addPaths,
  removeManual(id) {
    store.data.manual = store.data.manual.filter((g) => g.id !== id);
    delete store.data.edits[id];
    store.save();
    pushState();
  },
  async pickExe(id) {
    return (
      (
        await pick({
          title: t('Choose the executable'),
          defaultPath: store.game(id)?.root,
          properties: ['openFile'],
          filters: [{ name: t('Executables'), extensions: ['exe', 'bat', 'cmd'] }],
        })
      )[0] || null
    );
  },
  async pickImage() {
    const [src] = await pick({
      title: t('Choose an image'),
      properties: ['openFile'],
      filters: [{ name: t('Images'), extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] }],
    });
    if (!src) return null;
    const dest = path.join(store.dir, 'images', `perso-${Date.now().toString(36)}${path.extname(src).toLowerCase()}`);
    await fsp.copyFile(src, dest); // copie : l'original peut être déplacé sans risque
    return dest;
  },
  async pickFolder() {
    return (await pick({ properties: ['openDirectory'] }))[0] || null;
  },
  openFolder(id) {
    const g = store.game(id);
    if (g?.root) shell.openPath(g.root);
  },
  async exportData() {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: 'monolith-backup.json',
      filters: [{ name: t('Monolith backup'), extensions: ['json'] }],
    });
    if (r.canceled) return false;
    await fsp.writeFile(r.filePath, JSON.stringify(withoutKey(store.data), null, 1)); // sans la clé Steam
    return true;
  },
  async importData() {
    const [f] = await pick({ properties: ['openFile'], filters: [{ name: t('Monolith backup'), extensions: ['json'] }] });
    if (!f) return false;
    const d = JSON.parse((await fsp.readFile(f, 'utf8').catch(() => 'null')) || 'null');
    if (!d?.settings || !Array.isArray(d.games)) return { error: t('This file is not a Monolith backup.') };
    store.flush();
    fs.copyFileSync(store.file, path.join(store.dir, 'avant-import.json'));
    const { steamKey: mine } = store.data;
    store.data = store.sanitize({ ...d, steamKey: null });
    store.data.steamKey = mine;
    store.flush();
    applySystemSettings();
    pushState();
    return true;
  },
  fetchArt: () => fetchMissingArt(true),
  async artFor(id) {
    const g = store.data.owned.find((x) => x.id === id);
    if (!g || g.fullArt || !online()) return;
    g.fullArt = true;
    await artOf(g);
  },
  async install(id) {
    const g = store.data.owned.find((x) => x.id === id);
    if (!g?.installUri) return { error: t('This game cannot be installed from Monolith.') };
    try {
      await shell.openExternal(g.installUri);
      return {};
    } catch {
      return { error: t('The launcher did not open. Check that it is installed.') };
    }
  },
  // Dans le launcher du jeu s'il est installé, sinon dans le navigateur.
  async openShop(id) {
    const g = store.game(id);
    if (!g) return {};
    const { app: inApp, web, kind = 'page' } = await shopLinks(g, { fetch: (u, o) => net.fetch(u, o) });
    const hasApp = !!inApp && !!app.getApplicationNameForProtocol(inApp);
    try {
      await shell.openExternal(hasApp ? inApp : web);
      return { kind, inApp: hasApp };
    } catch {
      return { error: t('The store page did not open. Try again.') };
    }
  },
  // Sans confirmation du launcher, renvoie { confirm } : l'interface demande, puis rappelle avec « agreed ».
  async uninstall(id, agreed = false) {
    const g = store.game(id);
    if (!g || g.installUri) return {};
    if (launcher.sessions.has(id)) return { error: t('Close {game} before uninstalling it.', { game: g.title }) };
    const direct = uninstallPlan(g, []);
    const plan = direct?.uri && !direct.kind ? direct : uninstallPlan(g, await registered().catch(() => []));
    if (!plan) return { none: true };
    if (!plan.sure && !agreed) return { confirm: true };
    try {
      await (plan.uri ? shell.openExternal(plan.uri) : runUninstaller(plan));
    } catch {
      return { error: t('The uninstaller did not open. Try from the game’s launcher.') };
    }
    watchLeaving(g);
    return { kind: plan.kind || (plan.uri ? 'launcher' : 'program') };
  },
  async checkUpdate() {
    try {
      return { update: await checkUpdate() };
    } catch (e) {
      return { error: e.message };
    }
  },
  async startUpdate() {
    if (!update?.setup || downloading || setupFile) return;
    downloading = true;
    setUpdate({ phase: 'downloading', progress: 0, error: null });
    let shown = 0;
    try {
      setupFile = await downloadSetup(webFetch, update, updateDir(), {
        onProgress(p) {
          if (p - shown < 0.01) return;
          shown = p;
          setUpdate({ progress: p });
        },
      });
    } catch (e) {
      setUpdate({ phase: 'available', error: e.message });
    }
    downloading = false;
    if (setupFile) installUpdate();
  },
  openDownloadPage: () => shell.openExternal(PAGE),
  music: () => music.current,
  musicDo: (name, value) => music.send(name, value),
  setLanguage(code) {
    if (!LANGUAGES[code]) return;
    store.data.settings.language = code;
    store.save();
    setLanguage(code);
    buildTrayMenu();
    win.webContents.reload();
  },
  openSteamKeyPage: () => shell.openExternal('https://steamcommunity.com/dev/apikey'),
  async setSteamKey(raw) {
    const key = String(raw || '').trim();
    if (!validKey(key)) return { error: t('A Steam key has 32 characters: digits and letters from A to F.') };
    if (!safeStorage.isEncryptionAvailable()) return { error: t('Windows cannot encrypt the key in this session, so it was not saved.') };
    let games;
    try {
      games = await steamOwned(webFetch, { key, steamDir: store.data.steamDir, api: STEAM_API });
    } catch (e) {
      return { error: e.message };
    }
    store.data.steamKey = safeStorage.encryptString(key).toString('base64');
    await refreshOwned(games);
    fetchMissingArt();
    fetchMeta();
    return { total: games.length };
  },
  async removeSteamKey() {
    store.data.steamKey = null;
    store.data.owned = store.data.owned.filter((g) => g.source !== 'steam');
    await refreshOwned();
    store.flush();
    if (fs.existsSync(`${store.file}.bak`)) store.flush();
  },
  window(action) {
    if (action === 'min') win.minimize();
    if (action === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
    if (action === 'full') win.setFullScreen(!win.isFullScreen());
    if (action === 'close') win.close();
  },
};

// ---------- Démarrage ----------

// Design Verre : en ne redessinant qu'une partie de la fenêtre, Chromium peut flouter un reste de l'image précédente
// et laisser une cassure de couleur dans un panneau. On redessine donc toujours l'image entière.
app.commandLine.appendSwitch('ui-disable-partial-swap');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.whenReady().then(() => {
    app.setAppUserModelId('monolith.launcher');
    store = new Store(app.getPath('userData'));
    setLanguage(store.data.settings.language);
    ipcMain.on('strings', (e) => {
      e.returnValue = strings();
    });
    launcher = new Launcher({
      openExternal: (u) => shell.openExternal(u),
      onEvent(e) {
        if (e.type === 'ended') {
          if (e.seconds > 0) ((store.data.stats[e.id] ||= {}).pending ||= []).push({ s: e.seconds, base: bases.get(e.id) || 0 });
          store.save();
          if (quitting) return; // Monolith se ferme : la partie est notée, il n'y a plus de fenêtre à réafficher
          setTimeout(() => importHistory(true), 15000);
          if (store.data.settings.restoreAfter || e.failed) show();
        }
        send(e);
        pushState();
        if (e.type === 'ended' && update?.phase === 'ready') installUpdate();
      },
    });
    for (const [name, fn] of Object.entries(handlers)) ipcMain.handle(name, (_e, ...a) => fn(...a));
    createWindow();
    applySystemSettings();
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.setToolTip('Monolith');
    tray.on('click', show);
    buildTrayMenu();
    win.webContents.once('did-finish-load', () => {
      if (store.data.settings.scanOnStart || !store.data.lastScan) startScan();
      autoCheck(true);
      setInterval(() => autoCheck(), DAY / 24);
      // L'installateur de la mise à jour précédente ; il peut encore être en train de se terminer.
      setTimeout(() => {
        justUpdated = false;
        if (!downloading && !setupFile) fsp.rm(updateDir(), { recursive: true, force: true }).catch(() => {});
      }, 30000);
    });
  });
  app.on('before-quit', () => {
    quitting = true;
    music.stop();
    launcher?.stopAll();
    store?.flush();
  });
  app.on('window-all-closed', () => app.quit());
}
