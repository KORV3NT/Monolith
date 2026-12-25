'use strict';
// Temps de jeu et date de dernière partie enregistrés par les lanceurs. Lecture seule, sans connexion à un compte.
const fs = require('node:fs');
const path = require('node:path');

const GALAXY_DB = path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'GOG.com', 'Galaxy', 'storage', 'galaxy-2.0.db');

function parseVdf(text) {
  const root = {},
    stack = [root];
  let key = null;
  for (const m of text.matchAll(/"((?:\\.|[^"\\])*)"|([{}])/g)) {
    const top = stack.at(-1);
    if (m[2] === '{') {
      const o = {};
      if (key !== null) top[key.toLowerCase()] = o;
      stack.push(o);
      key = null;
    } else if (m[2] === '}') {
      if (stack.length > 1) stack.pop();
      key = null;
    } else if (key === null) key = m[1];
    else {
      top[key.toLowerCase()] = m[1];
      key = null;
    }
  }
  return root;
}

// { 'steam-1245620': { seconds, last } }
function fromSteam(steamDir) {
  const base = path.join(steamDir, 'userdata');
  const files = fs
    .readdirSync(base)
    .map((u) => path.join(base, u, 'config', 'localconfig.vdf'))
    .filter((f) => fs.existsSync(f));
  // Plusieurs comptes sur le PC : on prend le dernier utilisé.
  const file = files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!file) return {};
  const apps = parseVdf(fs.readFileSync(file, 'utf8')).userlocalconfigstore?.software?.valve?.steam?.apps || {};
  const out = {};
  for (const [id, a] of Object.entries(apps))
    if (a.playtime || a.lastplayed)
      out[`steam-${id}`] = { seconds: (Number(a.playtime) || 0) * 60, last: (Number(a.lastplayed) || 0) * 1000 };
  return out;
}

function fromGalaxy(file = GALAXY_DB) {
  if (!fs.existsSync(file)) return {};
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const out = {};
    // GOG Galaxy peut aussi centraliser Epic si l'utilisateur y a relié son compte.
    const id = (k) => (/^(gog|epic)_/.test(k) ? k.replace('_', '-') : null);
    for (const r of db.prepare('SELECT releaseKey k, MAX(minutesInGame) m FROM GameTimes GROUP BY releaseKey').all())
      if (id(r.k) && r.m > 0) out[id(r.k)] = { seconds: r.m * 60, last: 0 };
    for (const r of db.prepare('SELECT gameReleaseKey k, MAX(lastPlayedDate) d FROM LastPlayedDates GROUP BY gameReleaseKey').all()) {
      const t = Date.parse(`${String(r.d).replace(' ', 'T')}Z`);
      if (id(r.k) && t) (out[id(r.k)] ||= { seconds: 0, last: 0 }).last = t;
    }
    return out;
  } finally {
    db.close();
  }
}

const epicTime = (s) => {
  const [d, t] = s.split('-');
  return Date.parse(`${d.replace(/\./g, '-')}T${t.replace(/\./g, ':')}Z`);
};

// Sessions lisibles dans un journal Epic : { 'epic-Sugar': { '2030.01.15-10.00.00': secondes } }
function epicSessions(text, finished) {
  const out = {},
    open = {};
  let latest = null;
  const close = (app, end) => {
    const s = (epicTime(end) - epicTime(open[app])) / 1000;
    if (s > 0) (out[`epic-${app}`] ||= {})[open[app]] = Math.round(s);
    delete open[app];
  };
  for (const m of text.matchAll(
    /^\[(\d{4}\.\d\d\.\d\d-\d\d\.\d\d\.\d\d)[^\]]*\]\[[^\]]*\](?:LogPortalPublishTime: (Started|Stopped) tracking playtime for \S*:(\w+))?/gm,
  )) {
    latest = m[1];
    if (m[2] === 'Started') open[m[3]] = m[1];
    if (m[2] === 'Stopped' && open[m[3]]) close(m[3], m[1]);
  }
  // Epic fermé pendant la partie : on s'arrête à la dernière ligne connue.
  if (finished && latest) for (const app of Object.keys(open)) close(app, latest);
  return out;
}

// Même chose pour le launcher sorti fin 2026. Ses journaux contiennent des jetons : on n'en lit que les dates, le jeu et la durée.
const epicKey = (ms) => new Date(ms).toISOString().slice(0, 19).replace(/[-]/g, '.').replace('T', '-').replace(/:/g, '.');
function epicV2Sessions(text, finished) {
  const out = {},
    open = {};
  const add = (app, start, ms) => {
    if (ms >= 1000) (out[`epic-${app}`] ||= {})[epicKey(start)] = Math.round(ms / 1000);
  };
  for (const m of text.matchAll(
    /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\S* .*?category=Launch\.(GameSpawning|SessionEnded) app_id=\S*:(\w+)(?: .*?duration_ms=(\d+))?/gm,
  )) {
    const at = Date.parse(`${m[1]}Z`),
      app = m[3];
    if (m[2] === 'GameSpawning') open[app] = at;
    else {
      if (m[4]) add(app, at - Number(m[4]), Number(m[4]));
      delete open[app];
    }
  }
  const latest = finished && [...text.matchAll(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)/gm)].at(-1)?.[1];
  if (latest) for (const [app, at] of Object.entries(open)) add(app, at, Date.parse(`${latest}Z`) - at);
  return out;
}

function epicLastPlayed(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const games of Object.values(JSON.parse(fs.readFileSync(file, 'utf8')))) {
    const uses = {};
    for (const d of Object.values(games)) uses[d] = (uses[d] || 0) + 1;
    // Une même date répétée est une valeur de remplissage d'Epic, pas une vraie partie.
    for (const [key, d] of Object.entries(games)) if (uses[d] < 3 && Date.parse(d)) out[`epic-${key.split(':').at(-1)}`] = Date.parse(d);
  }
  return out;
}

// Epic n'efface que ses vieux journaux : `known` garde les sessions déjà vues.
function fromEpic(known) {
  const local = process.env.LOCALAPPDATA || '',
    dir = path.join(local, 'EpicGamesLauncher', 'Saved', 'Logs'),
    v2 = path.join(local, 'com.epicgames.eglv2'),
    v2logs = path.join(v2, 'logs');
  const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
  for (const f of list(dir).filter((x) => /^EpicGamesLauncher.*\.log$/.test(x))) {
    const found = epicSessions(fs.readFileSync(path.join(dir, f), 'utf8'), f.includes('backup'));
    for (const [id, s] of Object.entries(found)) Object.assign((known[id] ||= {}), s);
  }
  const logs = list(v2logs)
    .filter((x) => /^EpicGamesLauncher_.*\.log$/.test(x))
    .sort();
  logs.forEach((f, n) => {
    const found = epicV2Sessions(fs.readFileSync(path.join(v2logs, f), 'utf8'), n < logs.length - 1);
    for (const [id, s] of Object.entries(found)) Object.assign((known[id] ||= {}), s);
  });
  const out = {};
  for (const [id, s] of Object.entries(known))
    out[id] = {
      seconds: Object.values(s).reduce((a, b) => a + b, 0),
      last: Math.max(...Object.entries(s).map(([k, v]) => epicTime(k) + v * 1000)),
    };
  for (const [id, last] of Object.entries(epicLastPlayed(path.join(v2, 'last-played.json')))) {
    out[id] ||= { seconds: 0, last: 0 };
    out[id].last = Math.max(out[id].last, last);
  }
  return out;
}

// Sessions d'un journal du launcher Rockstar : { 'c:\\games\\gtav': { '2030-01-15T10:00:00': secondes } }
// Ces journaux contiennent aussi des jetons de connexion : on n'en lit que les dates et le dossier du jeu.
function rockstarSessions(text, finished) {
  const out = {};
  let root = null,
    start = null,
    latest = null,
    wait = false;
  const close = (end) => {
    const s = Math.round((Date.parse(end) - Date.parse(start)) / 1000);
    if (root && s > 0) (out[root] ||= {})[start] = s;
    start = null;
  };
  for (const m of text.matchAll(/^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)[^\]]*\](?: \[[^\]]*\]){2} \[(\w+)\] +(.*)$/gm)) {
    latest = `${m[1]}T${m[2]}`;
    if (m[3] !== 'gamelaunch') continue;
    if (m[4].startsWith('Begin game launch')) {
      wait = true;
      root = null;
      start = null;
    } else if (wait && m[4].startsWith('Path: ')) {
      root = path.normalize(m[4].slice(6).trim()).replace(/\\+$/, '').toLowerCase();
      wait = false;
    } else if (m[4].startsWith('Phase Two')) start = latest;
    else if (start && /^(Phase Five|Game exited)/.test(m[4])) close(latest);
  }
  if (finished && start && latest) close(latest);
  return out;
}

const ROCKSTAR_SAVES = [
  [/^red dead redemption 2$/i, 'Red Dead Redemption 2'],
  [/^(grand theft auto v|gta ?v)$/i, 'GTA V'],
  [/^(grand theft auto v|gta ?v) enhanced$/i, 'GTAV Enhanced'],
];

function fromRockstar(known, games, documents) {
  const base = path.join(documents, 'Rockstar Games'),
    logs = path.join(base, 'Launcher');
  if (!fs.existsSync(base)) return {};
  for (const f of fs.existsSync(logs) ? fs.readdirSync(logs).filter((x) => /^launcher(\.\d+)?\.log$/.test(x)) : []) {
    const found = rockstarSessions(fs.readFileSync(path.join(logs, f), 'utf8'), f !== 'launcher.log');
    for (const [root, s] of Object.entries(found)) Object.assign((known[root] ||= {}), s);
  }
  const out = {};
  for (const g of games) {
    const s = known[String(g.root).toLowerCase()] || {};
    let last = Math.max(0, ...Object.entries(s).map(([k, v]) => Date.parse(k) + v * 1000));
    const dir = ROCKSTAR_SAVES.find(([re]) => re.test(g.title))?.[1],
      profiles = dir && path.join(base, dir, 'Profiles');
    if (profiles && fs.existsSync(profiles))
      for (const p of fs.readdirSync(profiles))
        for (const f of fs.readdirSync(path.join(profiles, p)))
          if (/^S(RDR|GTA)\d+$/.test(f)) last = Math.max(last, fs.statSync(path.join(profiles, p, f)).mtimeMs);
    const seconds = Object.values(s).reduce((a, b) => a + b, 0);
    if (seconds || last) out[g.id] = { seconds, last: Math.round(last) };
  }
  return out;
}

function readHistory({
  steamDir,
  epicKnown = {},
  rockstarKnown = {},
  games = [],
  documents = path.join(process.env.USERPROFILE || '', 'Documents'),
}) {
  const out = {};
  for (const read of [
    () => fromEpic(epicKnown),
    () => fromRockstar(rockstarKnown, games, documents),
    () => fromGalaxy(),
    () => (steamDir ? fromSteam(steamDir) : {}),
  ]) {
    try {
      for (const [id, h] of Object.entries(read()))
        out[id] = { seconds: Math.max(h.seconds, out[id]?.seconds || 0), last: Math.max(h.last, out[id]?.last || 0) };
    } catch {
      /* lanceur absent, ou fichier occupé : on réessaiera */
    }
  }
  return out;
}

// Reporte le total du lanceur sans compter deux fois les parties mesurées par Monolith.
// Chaque partie retient `base`, le total du lanceur au moment du lancement : peu importe qui des deux note la partie en premier.
function applyLauncher(stat, fresh) {
  const known = stat.launcher?.seconds || 0;
  let level = 0;
  stat.pending = (stat.pending || [])
    .map((p) => (typeof p === 'number' ? { s: p, base: Math.max(0, known - p) } : p)) // ancien format
    .filter((p) => {
      const from = Math.max(p.base, level),
        gained = fresh.seconds - from;
      if (gained < p.s * 0.5) return true;
      level = from + Math.min(p.s, gained);
      return false;
    });
  for (const p of stat.pending) p.base = Math.max(p.base, level);
  stat.launcher = fresh;
  return stat;
}

module.exports = {
  readHistory,
  applyLauncher,
  parseVdf,
  epicSessions,
  epicV2Sessions,
  epicLastPlayed,
  rockstarSessions,
  fromSteam,
  fromGalaxy,
};
