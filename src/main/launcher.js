'use strict';
// Lance un jeu et mesure le temps de jeu en surveillant ses processus.
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { t } = require('./i18n');
const { launchBattlenet } = require('./battlenet');

const TICK = 1000;
const LIST_EVERY = 3000; // liste complète des processus : plus coûteuse, donc plus rare
const START_TIMEOUT = 90000; // au-delà, on considère que le jeu n'a pas démarré
const QUICK_EXIT = 20000;

// Relais qui précèdent le jeu : leur présence ne prouve pas que le jeu tourne.
const RELAY = /launch|^start_protected_game$|^play(gtav|rdr2)$|_be$|_eac$/i;
// Noms trop répandus : on ignore ceux qui tournaient déjà avant le lancement.
const COMMON = /^(launcher|game|main|start|client|app|play)$/i;

// Découpe une ligne d'arguments en respectant les guillemets.
function splitArgs(line) {
  return [...String(line || '').matchAll(/(?:[^\s"]+|"[^"]*")+/g)].map((m) => m[0].replace(/"/g, ''));
}

// [{ name, pid }] de tous les processus, ou null si Windows ne répond pas
function processes() {
  return new Promise((resolve) => {
    execFile('tasklist.exe', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve(null);
      resolve(
        [...out.matchAll(/^"([^"]+)","(\d+)"/gm)].map((m) => ({ name: m[1].replace(/\.exe$/i, '').toLowerCase(), pid: Number(m[2]) })),
      );
    });
  });
}

// true : vivant ; false : terminé ; null : protégé (anti-triche), impossible à dire sans la liste complète
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'ESRCH' ? false : null;
  }
}

async function fileHas(file, needle) {
  let tail = '';
  try {
    for await (const chunk of fs.createReadStream(file, { encoding: 'latin1', highWaterMark: 1 << 20 })) {
      if ((tail + chunk).includes(needle)) return true;
      tail = chunk.slice(-needle.length);
    }
  } catch {
    /* fichier absent ou protégé */
  }
  return false;
}

// Un jeu Steam lancé en direct ne retrouve ta session que s'il est prévu pour : soit il se relance
// lui-même par Steam, soit il porte son numéro Steam à côté de son exécutable et Steam est déjà ouvert.
async function steamReconnects(exe, steamOpen) {
  const dir = path.dirname(exe);
  if (steamOpen && fs.existsSync(path.join(dir, 'steam_appid.txt'))) return true;
  // Unreal embarque toujours cette fonction sans forcément l'appeler : sa présence n'y prouve rien.
  if (/[\\/]binaries[\\/]win/i.test(exe)) return false;
  const unity = path.join(dir, `${path.basename(exe, path.extname(exe))}_Data`, 'Managed', 'Assembly-CSharp.dll');
  return (await fileHas(exe, 'RestartAppIfNecessary')) || (await fileHas(unity, 'RestartAppIfNecessary'));
}

// Mode « Automatique » : direct dès que possible, par le launcher quand c'est lui qui transmet la connexion.
async function chooseMode(game, steamOpen) {
  if (game.launchMode === 'direct' || game.launchMode === 'launcher') return game.launchMode;
  if (!(game.uri || game.bnet) || game.custom) return 'direct';
  if (game.official) return 'launcher'; // Steam ajoute les options que ce launcher attend
  if (game.source === 'steam') return game.exe && (await steamReconnects(game.exe, steamOpen)) ? 'direct' : 'launcher';
  // Ubisoft Connect est ouvert par le jeu lui-même.
  return game.source === 'ubisoft' ? 'direct' : 'launcher';
}

class Launcher {
  constructor({ openExternal, onEvent, bnetOptions = {} }) {
    this.bnetOptions = bnetOptions;
    this.openExternal = openExternal;
    this.onEvent = onEvent;
    this.sessions = new Map();
  }

  // mode : 'direct' (exécutable), 'launcher' (Steam, Epic…) ou rien pour le choix automatique. Renvoie le mode utilisé.
  async launch(game, asked) {
    if (this.sessions.has(game.id)) throw new Error(t('This game is already running.'));
    const list = (await processes()) || [];
    const open = (name) => list.some((p) => p.name === name);
    const before = new Set(list.map((p) => p.pid));
    const mode = asked || (await chooseMode(game, open('steam')));
    if (mode === 'launcher' && game.bnet) {
      const s = { isOver: () => !this.sessions.has(game.id) || !!this.sessions.get(game.id).start };
      const first = launchBattlenet(game.bnet, { running: open('battle.net'), isOver: s.isOver, ...this.bnetOptions });
      this.track(game, mode, before);
      first.catch(() => this.sessions.get(game.id)?.stop());
      if (!fs.existsSync(game.bnet.client || '')) await first;
      return mode;
    }
    if (mode === 'launcher' && game.uri) await this.openExternal(game.uri);
    else if (game.aumid && !game.exeOverride) this.detach('explorer.exe', [`shell:AppsFolder\\${game.aumid}`]);
    else await this.direct(game);
    this.track(game, mode, before);
    return mode;
  }

  detach(file, args, options = {}) {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', ...options });
    child.on('error', () => {});
    child.unref();
    return child;
  }

  direct(game) {
    const exe = game.exeOverride || game.exe;
    if (!exe || !fs.existsSync(exe)) throw new Error(t('Executable not found. Choose another one in the game settings.'));
    const args = splitArgs(game.args);
    const cwd = game.cwd && fs.existsSync(game.cwd) ? game.cwd : path.dirname(exe);
    if (game.admin || !/\.exe$/i.test(exe)) return this.shellStart(exe, args, cwd, game.admin);
    return new Promise((resolve, reject) => {
      const child = spawn(exe, args, { cwd, detached: true, stdio: 'ignore' });
      child.once('spawn', () => {
        child.unref();
        resolve();
      });
      child.once('error', (e) => {
        // L'exécutable réclame les droits administrateur : Windows affiche sa demande habituelle.
        if (e.code === 'EACCES' || e.code === 'UNKNOWN') this.shellStart(exe, args, cwd, true).then(resolve, reject);
        else reject(new Error(t('Windows refuses to start this file ({code}).', { code: e.code })));
      });
    });
  }

  shellStart(exe, args, cwd, admin) {
    // Les valeurs passent par l'environnement : aucun risque d'injection dans la commande.
    const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
    const cmd = `$p=@{FilePath=$env:MONO_EXE;WorkingDirectory=$env:MONO_CWD}; if($env:MONO_ARGS){$p.ArgumentList=$env:MONO_ARGS}; ${admin ? "$p.Verb='RunAs';" : ''} Start-Process @p -ErrorAction Stop`;
    return new Promise((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', cmd],
        { windowsHide: true, env: { ...process.env, MONO_EXE: exe, MONO_CWD: cwd, MONO_ARGS: quoted } },
        (err) => (err ? reject(new Error(t('Launch cancelled or refused by Windows.'))) : resolve()),
      );
    });
  }

  track(game, mode, before = new Set()) {
    const exe = game.exeOverride || game.exe;
    const names = new Set((game.procNames || []).map((n) => n.toLowerCase()));
    if (exe && game.source !== 'riot') names.add(path.basename(exe, path.extname(exe)).toLowerCase());
    const hasReal = [...names].some((n) => !RELAY.test(n));
    // pids : processus du jeu vus à la dernière liste ; real : le vrai jeu a été vu, les relais ne comptent plus
    const s = { id: game.id, asked: Date.now(), start: null, realStart: null, lastSeen: null, real: false, pids: [], listedAt: 0 };
    this.sessions.set(game.id, s);
    this.onEvent({ type: 'started', id: game.id });
    const canFallback = mode === 'direct' && !!(game.uri || game.bnet);
    const patience = game.bnet && mode === 'launcher' ? START_TIMEOUT + 60000 : START_TIMEOUT; // Battle.net peut devoir s'ouvrir d'abord
    const finish = (seconds, failed) => {
      clearInterval(s.timer);
      this.sessions.delete(game.id);
      this.onEvent({ type: 'ended', id: game.id, seconds, failed, canFallback });
    };
    // Le launcher officiel d'un jeu peut rester ouvert sans que l'on joue : son temps ne compte pas.
    const counts = () => s.start && (s.real || !game.official);
    s.stop = () => finish(counts() ? Math.round((s.lastSeen - s.start) / 1000) : 0, false);

    let busy = false;
    const tick = async () => {
      const now = Date.now();
      const states = s.pids.map(alive);
      if (states.includes(true)) {
        s.lastSeen = now;
        // Un relais peut rester ouvert à côté du jeu : on continue à guetter le vrai.
        if (s.real || !hasReal || now - s.listedAt < LIST_EVERY) return;
      }
      // Processus protégé : seule la liste complète fait foi, à un rythme plus lent.
      if (states.includes(null) && now - s.listedAt < LIST_EVERY) return;
      if (!s.start && now - s.listedAt < LIST_EVERY) return;
      s.listedAt = now;
      const list = await processes();
      if (!list || !this.sessions.has(game.id)) return;
      const mine = list.filter((p) => names.has(p.name) && !(COMMON.test(p.name) && before.has(p.pid)));
      const real = mine.filter((p) => !RELAY.test(p.name));
      if (real.length && !s.real) {
        s.real = true;
        s.realStart = now;
        if (game.official) s.start = now;
      }
      s.pids = (s.real ? real : mine).map((p) => p.pid);
      if (s.pids.length) {
        s.start ??= s.asked;
        s.lastSeen = Date.now();
        return;
      }
      if (!s.start) {
        if (now - s.asked > patience) finish(0, true);
        return;
      }
      // Seul un relais est passé : le jeu peut encore mettre du temps à arriver.
      if (!s.real && hasReal && now - s.asked < patience) return;
      // Un jeu qui a vraiment tourné s'arrête tout de suite ; un démarrage très bref peut cacher un second processus.
      const grace = s.real && s.lastSeen - s.realStart > QUICK_EXIT ? 1500 : 8000;
      if (now - s.lastSeen >= grace) {
        const ms = s.lastSeen - s.start;
        finish(counts() ? Math.round(ms / 1000) : 0, ms < QUICK_EXIT);
      }
    };
    s.timer = setInterval(() => {
      if (!busy) {
        busy = true;
        tick().finally(() => {
          busy = false;
        });
      }
    }, TICK);
  }

  stopAll() {
    for (const s of [...this.sessions.values()]) s.stop();
  }
}

// Un jeu de la bibliothèque tourne-t-il déjà, même lancé sans Monolith ? Les launchers et les outils ne comptent pas.
async function gameRunning(games) {
  const names = new Set(
    games
      .filter((g) => g.kind !== 'tool' && g.source !== 'riot' && !g.official)
      .flatMap((g) => [...(g.procNames || []), g.exe && path.basename(g.exe, path.extname(g.exe))])
      .filter((n) => n && !RELAY.test(n) && !COMMON.test(n))
      .map((n) => n.toLowerCase()),
  );
  return ((await processes()) || []).some((p) => names.has(p.name));
}

module.exports = { Launcher, gameRunning, splitArgs, chooseMode, steamReconnects };
