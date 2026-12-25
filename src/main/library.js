'use strict';
// Jeux possédés, installés ou non. Epic et GOG : copie locale de la bibliothèque. Steam : service officiel, avec la clé de l'utilisateur.
const fs = require('node:fs');
const path = require('node:path');
const { t } = require('./i18n');
const { parseVdf } = require('./history');
const { epicCatalog, epicGame, prettyTitle, steamArt } = require('./scanner');

const EPIC_ACCOUNTS = path.join(process.env.LOCALAPPDATA || '', 'com.epicgames.eglv2', 'cache', 'prod', 'account');
const GALAXY_DB = path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'GOG.com', 'Galaxy', 'storage', 'galaxy-2.0.db');
const STEAM_TOOLS = new Set([228980, 250820, 431960, 1070560, 1391110, 1628350]);

async function epicOwned(accounts = EPIC_ACCOUNTS) {
  if (!fs.existsSync(accounts)) return [];
  const catalog = await epicCatalog(),
    out = [];
  for (const a of fs.readdirSync(accounts)) {
    const file = path.join(accounts, a, 'library-cache.json');
    if (!fs.existsSync(file)) continue;
    for (const x of JSON.parse(fs.readFileSync(file, 'utf8')).items || []) {
      const id = x.appId || {},
        info = catalog.byItem.get(id.itemId);
      if (!x.owned || !id.appName || id.namespaceId === 'ue' || x.recordType !== 'APPLICATION') continue;
      // Extensions et contenus additionnels : pas des jeux à part entière.
      if (info && (info.mainGameItem || !(info.categories || []).some((c) => /^games(\/|$)/.test(c.path)))) continue;
      const g = epicGame(catalog, { app: id.appName, item: id.itemId, namespace: id.namespaceId, root: '', title: x.title });
      out.push({ id: g.id, source: 'epic', title: g.title, artUrls: g.artUrls, installUri: g.uri.replace(/\?.*$/, '?action=install') });
    }
  }
  return out;
}

function gogOwned(file = GALAXY_DB) {
  if (!fs.existsSync(file)) return [];
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const pieces = (type) =>
      new Map(
        db
          .prepare('SELECT g.releaseKey k, g.value v FROM GamePieces g JOIN GamePieceTypes t ON t.id = g.gamePieceTypeId WHERE t.type = ?')
          .all(type)
          .map((r) => {
            try {
              return [r.k, JSON.parse(r.v)];
            } catch {
              return [r.k, null];
            }
          }),
      );
    const titles = pieces('title'),
      dlcs = new Set([...pieces('dlcs').values()].flatMap((d) => d?.dlcs || []));
    return (
      db
        .prepare("SELECT DISTINCT releaseKey k FROM LibraryReleases WHERE releaseKey LIKE 'gog\\_%' ESCAPE '\\'")
        .all()
        .map((r) => ({ k: r.k, title: titles.get(r.k)?.title }))
        // GOG range aussi dans la bibliothèque des DLC, des packs et des codes de réduction.
        .filter((g) => g.title && !dlcs.has(g.k) && !/discount code|\bbundle$/i.test(g.title))
        .map((g) => ({
          id: g.k.replace('_', '-'),
          source: 'gog',
          title: prettyTitle(g.title),
          installUri: `goggalaxy://openGameView/${g.k.slice(4)}`,
        }))
    );
  } finally {
    db.close();
  }
}

// Identifiant public du dernier compte Steam utilisé sur ce PC.
function steamAccount(steamDir) {
  const users = parseVdf(fs.readFileSync(path.join(steamDir, 'config', 'loginusers.vdf'), 'utf8')).users || {};
  const ids = Object.entries(users).filter(([id]) => /^\d{17}$/.test(id));
  ids.sort(
    ([, a], [, b]) => (Number(b.mostrecent) || 0) - (Number(a.mostrecent) || 0) || (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0),
  );
  return ids[0]?.[0] || null;
}

const validKey = (key) => /^[0-9A-F]{32}$/i.test(key);

// La clé voyage dans un en-tête, jamais dans l'adresse, pour ne pas finir dans un journal.
async function steamOwned(fetch, { key, steamDir, api = 'https://api.steampowered.com' }) {
  let account = null;
  try {
    account = steamAccount(steamDir);
  } catch {
    /* Steam absent */
  }
  if (!account) throw new Error(t('No Steam account found on this PC. Sign in to Steam once.'));
  const r = await fetch(
    `${api}/IPlayerService/GetOwnedGames/v1/?steamid=${account}&include_appinfo=1&include_played_free_games=1&format=json`,
    { headers: { 'x-webapi-key': key }, signal: AbortSignal.timeout(20000) },
  ).catch(() => {
    throw new Error(t('Steam is not responding. Check your internet connection.'));
  });
  if (r.status === 401 || r.status === 403) throw new Error(t('Steam refuses this key. Check that you copied it completely.'));
  if (!r.ok) throw new Error(t('Steam returned an error ({code}). Try again later.', { code: String(r.status) }));
  const games = (await r.json().catch(() => null))?.response?.games;
  if (!Array.isArray(games))
    throw new Error(t('Steam returned no games. The key must come from the same account as the one used in Steam.'));
  const out = [];
  for (const g of games) {
    if (!g.appid || !g.name || STEAM_TOOLS.has(g.appid)) continue;
    out.push({
      id: `steam-${g.appid}`,
      source: 'steam',
      appid: String(g.appid),
      title: prettyTitle(g.name),
      installUri: `steam://install/${g.appid}`,
      played: { seconds: (g.playtime_forever || 0) * 60, last: (g.rtime_last_played || 0) * 1000 },
      art: await steamArt(steamDir, g.appid),
    });
  }
  return out;
}

module.exports = { epicOwned, gogOwned, steamOwned, steamAccount, validKey };
