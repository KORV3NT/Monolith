'use strict';
// Jeux Blizzard : liste tenue par l'agent Battle.net, et lancement par le client, qui transmet la connexion au jeu.
const fs = require('node:fs');
const path = require('node:path');
const { t } = require('./i18n');
const { spawn } = require('node:child_process');

const PRODUCT_DB = path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Battle.net', 'Agent', 'product.db');
const LOGS = path.join(process.env.LOCALAPPDATA || '', 'Battle.net', 'Logs');

// Codes de la commande « launch ». Pour un jeu absent de la liste, « launch_uid » accepte l'identifiant de l'agent.
const CODES = {
  prometheus: 'Pro',
  wow: 'WoW',
  wowf: 'WoWF',
  wow_classic: 'WoWC',
  wow_classic_era: 'WoWC',
  hs_beta: 'WTCG',
  heroes: 'Hero',
  diablo3: 'D3',
  fenris: 'Fen',
  osi: 'OSI',
  s1: 'S1',
  s2: 'S2',
  w3: 'W3',
};
const command = (uid) => (CODES[uid] ? `launch ${CODES[uid]}` : `launch_uid ${uid}`);

// Lecture minimale du format protobuf : [numéro de champ, contenu] des champs de type texte ou message.
function* fields(buf) {
  let i = 0;
  const varint = () => {
    let v = 0,
      shift = 0,
      b;
    do {
      b = buf[i++];
      v += (b & 127) * 2 ** shift;
      shift += 7;
    } while (b & 128 && i < buf.length);
    return v;
  };
  while (i < buf.length) {
    const tag = varint(),
      type = tag & 7;
    if (type === 2) {
      const n = varint();
      if (i + n > buf.length) return;
      yield [tag >>> 3, buf.subarray(i, i + n)];
      i += n;
    } else if (type === 0) varint();
    else if (type === 1) i += 8;
    else if (type === 5) i += 4;
    else return;
  }
}

// [{ uid, dir }] des jeux installés
function parseProducts(buf) {
  const out = [];
  for (const [n, product] of fields(buf)) {
    if (n !== 1) continue;
    let uid = null,
      dir = null;
    for (const [k, v] of fields(product)) {
      if (k === 1) uid = v.toString('utf8');
      if (k === 3) for (const [m, x] of fields(v)) if (m === 1) dir = x.toString('utf8');
    }
    // L'agent, le client et leurs composants ne sont pas des jeux.
    if (uid && dir && !/^(agent.*|battle\.net|bna|bdk.*)$/i.test(uid) && !/[\\/]programdata[\\/]/i.test(dir))
      out.push({ uid, dir: path.normalize(dir) });
  }
  return out;
}

function installed() {
  try {
    return parseProducts(fs.readFileSync(PRODUCT_DB));
  } catch {
    return [];
  }
}

// Battle.net note dans son journal qu'il a bien pris le lancement en charge.
function acknowledged(uid, since, dir = LOGS) {
  try {
    const last = fs
      .readdirSync(dir)
      .filter((f) => /^battle\.net-.*\.log$/i.test(f))
      .map((f) => path.join(dir, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    for (const m of fs
      .readFileSync(last, 'utf8')
      .matchAll(/^\w (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d).*opType=Execute .*newStatus=(?:Pending|On) agentUid=(\S+)/gm)) {
      if (m[3] === uid && Date.parse(`${m[1]}T${m[2]}`) >= since - 1000) return true;
    }
  } catch {
    /* pas de journal */
  }
  return false;
}

// Client fermé : sa première ouverture ignore parfois la commande. On la répète tant que ni lui ni le jeu ne réagit.
async function launchBattlenet({ uid, client }, { running, isOver, logs, every = 10000, tries = 5 }) {
  if (!client || !fs.existsSync(client))
    throw new Error(t('Battle.net was not found. Reinstall it, or choose “Always directly” in the game details.'));
  const since = Date.now();
  const send = () => {
    const c = spawn(client, [`--exec=${command(uid)}`], { detached: true, stdio: 'ignore' });
    c.on('error', () => {});
    c.unref();
  };
  send();
  if (running) return;
  for (let i = 1; i < tries; i++) {
    await new Promise((r) => setTimeout(r, every));
    if (isOver() || acknowledged(uid, since, logs)) return;
    send();
  }
}

module.exports = { installed, parseProducts, acknowledged, launchBattlenet, command };
