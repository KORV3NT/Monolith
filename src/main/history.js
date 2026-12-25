'use strict';
// Temps de jeu et date de dernière partie enregistrés par les lanceurs. Lecture seule, sans connexion à un compte.
const fs = require('node:fs');
const path = require('node:path');

const GALAXY_DB = 'C:\\ProgramData\\GOG.com\\Galaxy\\storage\\galaxy-2.0.db';

function parseVdf(text) {
  const root = {}, stack = [root];
  let key = null;
  for (const m of text.matchAll(/"((?:\\.|[^"\\])*)"|([{}])/g)) {
    const top = stack.at(-1);
    if (m[2] === '{') { const o = {}; if (key !== null) top[key.toLowerCase()] = o; stack.push(o); key = null; }
    else if (m[2] === '}') { if (stack.length > 1) stack.pop(); key = null; }
    else if (key === null) key = m[1];
    else { top[key.toLowerCase()] = m[1]; key = null; }
  }
  return root;
}

// { 'steam-1245620': { seconds, last } }
function fromSteam(steamDir) {
  const base = path.join(steamDir, 'userdata');
  const files = fs.readdirSync(base).map((u) => path.join(base, u, 'config', 'localconfig.vdf')).filter((f) => fs.existsSync(f));
  // Plusieurs comptes sur le PC : on prend le dernier utilisé.
  const file = files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!file) return {};
  const apps = parseVdf(fs.readFileSync(file, 'utf8')).userlocalconfigstore?.software?.valve?.steam?.apps || {};
  const out = {};
  for (const [id, a] of Object.entries(apps)) if (a.playtime || a.lastplayed) out[`steam-${id}`] = { seconds: (Number(a.playtime) || 0) * 60, last: (Number(a.lastplayed) || 0) * 1000 };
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
    for (const r of db.prepare('SELECT releaseKey k, MAX(minutesInGame) m FROM GameTimes GROUP BY releaseKey').all()) if (id(r.k) && r.m > 0) out[id(r.k)] = { seconds: r.m * 60, last: 0 };
    for (const r of db.prepare('SELECT gameReleaseKey k, MAX(lastPlayedDate) d FROM LastPlayedDates GROUP BY gameReleaseKey').all()) {
      const t = Date.parse(`${String(r.d).replace(' ', 'T')}Z`);
      if (id(r.k) && t) (out[id(r.k)] ||= { seconds: 0, last: 0 }).last = t;
    }
    return out;
  } finally { db.close(); }
}

const epicTime = (s) => { const [d, t] = s.split('-'); return Date.parse(`${d.replace(/\./g, '-')}T${t.replace(/\./g, ':')}Z`); };

// Sessions lisibles dans un journal Epic : { 'epic-Sugar': { '2030.01.15-10.00.00': secondes } }
function epicSessions(text, finished) {
  const out = {}, open = {};
  let latest = null;
  const close = (app, end) => { const s = (epicTime(end) - epicTime(open[app])) / 1000; if (s > 0) (out[`epic-${app}`] ||= {})[open[app]] = Math.round(s); delete open[app]; };
  for (const m of text.matchAll(/^\[(\d{4}\.\d\d\.\d\d-\d\d\.\d\d\.\d\d)[^\]]*\]\[[^\]]*\](?:LogPortalPublishTime: (Started|Stopped) tracking playtime for \S*:(\w+))?/gm)) {
    latest = m[1];
    if (m[2] === 'Started') open[m[3]] = m[1];
    if (m[2] === 'Stopped' && open[m[3]]) close(m[3], m[1]);
  }
  // Epic fermé pendant la partie : on s'arrête à la dernière ligne connue.
  if (finished && latest) for (const app of Object.keys(open)) close(app, latest);
  return out;
}

// Epic n'efface que ses vieux journaux : `known` garde les sessions déjà vues.
function fromEpic(known) {
  const dir = path.join(process.env.LOCALAPPDATA || '', 'EpicGamesLauncher', 'Saved', 'Logs');
  if (!fs.existsSync(dir)) return {};
  for (const f of fs.readdirSync(dir).filter((x) => /^EpicGamesLauncher.*\.log$/.test(x))) {
    const found = epicSessions(fs.readFileSync(path.join(dir, f), 'utf8'), f.includes('backup'));
    for (const [id, s] of Object.entries(found)) Object.assign((known[id] ||= {}), s);
  }
  const out = {};
  for (const [id, s] of Object.entries(known)) out[id] = { seconds: Object.values(s).reduce((a, b) => a + b, 0), last: Math.max(...Object.entries(s).map(([k, v]) => epicTime(k) + v * 1000)) };
  return out;
}

function readHistory(steamDir, epicKnown) {
  const out = {};
  for (const read of [() => fromEpic(epicKnown), () => fromGalaxy(), () => (steamDir ? fromSteam(steamDir) : {})]) {
    try {
      for (const [id, h] of Object.entries(read())) out[id] = { seconds: Math.max(h.seconds, out[id]?.seconds || 0), last: Math.max(h.last, out[id]?.last || 0) };
    } catch { /* lanceur absent, ou fichier occupé : on réessaiera */ }
  }
  return out;
}

// Reporte le total du lanceur sans compter deux fois les parties mesurées par Monolith.
function applyLauncher(stat, fresh) {
  stat.pending ||= [];
  if (!stat.launcher) stat.pending = [];
  else {
    let gained = fresh.seconds - stat.launcher.seconds;
    stat.pending = stat.pending.filter((s) => { if (gained < s * 0.5) return true; gained -= s; return false; });
  }
  stat.launcher = fresh;
  return stat;
}

module.exports = { readHistory, applyLauncher, parseVdf, epicSessions, fromSteam, fromGalaxy };
