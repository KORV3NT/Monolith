'use strict';
// Lance un jeu et mesure le temps de jeu en surveillant ses processus.
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const POLL = 5000;
const START_TIMEOUT = 90000; // au-delà, on considère que le jeu n'a pas démarré
const QUICK_EXIT = 20000;

// Découpe une ligne d'arguments en respectant les guillemets.
function splitArgs(line) {
  return [...String(line || '').matchAll(/(?:[^\s"]+|"[^"]*")+/g)].map((m) => m[0].replace(/"/g, ''));
}

function runningNames() {
  return new Promise((resolve) => {
    execFile('tasklist.exe', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve(null);
      resolve(new Set([...out.matchAll(/^"([^"]+)"/gm)].map((m) => m[1].replace(/\.exe$/i, '').toLowerCase())));
    });
  });
}

class Launcher {
  constructor({ openExternal, onEvent }) {
    this.openExternal = openExternal;
    this.onEvent = onEvent;
    this.sessions = new Map();
  }

  // mode : 'direct' (exécutable) ou 'launcher' (Steam, Epic…)
  async launch(game, mode = game.launchMode || 'direct') {
    if (this.sessions.has(game.id)) throw new Error('Ce jeu est déjà en cours.');
    if (mode === 'launcher' && game.uri) await this.openExternal(game.uri);
    else if (game.aumid && !game.exeOverride) this.detach('explorer.exe', [`shell:AppsFolder\\${game.aumid}`]);
    else await this.direct(game);
    this.track(game, mode);
  }

  detach(file, args, options = {}) {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', ...options });
    child.on('error', () => {});
    child.unref();
    return child;
  }

  direct(game) {
    const exe = game.exeOverride || game.exe;
    if (!exe || !fs.existsSync(exe)) throw new Error('Exécutable introuvable. Choisis-en un autre dans les réglages du jeu.');
    const args = splitArgs(game.args);
    const cwd = game.cwd && fs.existsSync(game.cwd) ? game.cwd : path.dirname(exe);
    if (game.admin || !/\.exe$/i.test(exe)) return this.shellStart(exe, args, cwd, game.admin);
    return new Promise((resolve, reject) => {
      const child = spawn(exe, args, { cwd, detached: true, stdio: 'ignore' });
      child.once('spawn', () => { child.unref(); resolve(); });
      child.once('error', (e) => {
        // L'exécutable réclame les droits administrateur : Windows affiche sa demande habituelle.
        if (e.code === 'EACCES' || e.code === 'UNKNOWN') this.shellStart(exe, args, cwd, true).then(resolve, reject);
        else reject(new Error(`Windows refuse de lancer ce fichier (${e.code}).`));
      });
    });
  }

  shellStart(exe, args, cwd, admin) {
    // Les valeurs passent par l'environnement : aucun risque d'injection dans la commande.
    const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
    const cmd = `$p=@{FilePath=$env:MONO_EXE;WorkingDirectory=$env:MONO_CWD}; if($env:MONO_ARGS){$p.ArgumentList=$env:MONO_ARGS}; ${admin ? "$p.Verb='RunAs';" : ''} Start-Process @p -ErrorAction Stop`;
    return new Promise((resolve, reject) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd],
        { windowsHide: true, env: { ...process.env, MONO_EXE: exe, MONO_CWD: cwd, MONO_ARGS: quoted } },
        (err) => (err ? reject(new Error('Lancement annulé ou refusé par Windows.')) : resolve()));
    });
  }

  track(game, mode) {
    const exe = game.exeOverride || game.exe;
    const names = new Set((game.procNames || []).map((n) => n.toLowerCase()));
    if (exe && game.source !== 'riot') names.add(path.basename(exe, path.extname(exe)).toLowerCase());
    const s = { id: game.id, asked: Date.now(), start: null, lastSeen: null, misses: 0 };
    this.sessions.set(game.id, s);
    this.onEvent({ type: 'started', id: game.id });
    const canFallback = mode === 'direct' && !!game.uri;
    const finish = (seconds, failed) => {
      clearInterval(s.timer);
      this.sessions.delete(game.id);
      this.onEvent({ type: 'ended', id: game.id, seconds, failed, canFallback });
    };
    s.stop = () => finish(s.start ? Math.round((s.lastSeen - s.start) / 1000) : 0, false);
    let busy = false;
    s.timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      const running = await runningNames();
      busy = false;
      if (!running || !this.sessions.has(game.id)) return;
      const now = Date.now();
      if ([...names].some((n) => running.has(n))) {
        s.start ??= s.asked;
        s.lastSeen = now;
        s.misses = 0;
      } else if (s.start) {
        // Trois absences de suite : les relais lanceur -> jeu ne coupent pas la session.
        if (++s.misses >= 3) { const ms = s.lastSeen - s.start; finish(Math.round(ms / 1000), ms < QUICK_EXIT); }
      } else if (now - s.asked > START_TIMEOUT) finish(0, true);
    }, POLL);
  }

  stopAll() { for (const s of [...this.sessions.values()]) s.stop(); }
}

module.exports = { Launcher, splitArgs };
