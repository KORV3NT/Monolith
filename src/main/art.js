'use strict';
// Images manquantes : catalogue Epic local, magasin Steam, puis base publique de GOG, qui couvre tous les launchers.
// Seul le titre ou l'identifiant du jeu est envoyé.
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { norm } = require('./exe-picker');

const CDN = 'https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps';

async function download(fetch, url, dir) {
  if (!url || !/^https:\/\//.test(url)) return null;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  const type = r?.headers.get('content-type') || '';
  if (!r?.ok || !/^image\/(jpeg|png|webp)/.test(type)) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 1000 || buf.length > 20e6) return null;
  const file = path.join(
    dir,
    `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}.${type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'}`,
  );
  await fsp.writeFile(file, buf);
  return file;
}

async function steamSearch(fetch, title) {
  const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=french&cc=FR`, {
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!r?.ok) return null;
  const items = (await r.json().catch(() => null))?.items || [];
  const n = norm(title);
  // Correspondance stricte : mieux vaut aucune jaquette que celle d'un autre jeu.
  return items.find((i) => norm(i.name) === n) || items.find((i) => n.length >= 6 && norm(i.name).startsWith(n)) || null;
}

// ---------- Base de GOG (GamesDB) ----------

const GAMESDB = 'https://gamesdb.gog.com';
// Titres locaux qui diffèrent du nom du jeu.
const ALIASES = { minecraftlauncher: 'Minecraft: Java Edition' };

// Identifiant du jeu chez son launcher : la correspondance la plus sûre.
function releaseOf(game, steamId) {
  if (game.bnet) return ['battlenet', game.bnet.uid];
  const [, source, id] = game.id?.match(/^(riot|epic|gog)-(.+?)(?:-live)?$/) || [];
  if (source) return [source, id];
  return steamId ? ['steam', steamId] : null;
}

async function gamesDb(fetch, url) {
  const r = await fetch(`${GAMESDB}${url}`, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
}

// Leur « logo » n'est qu'une copie de la jaquette : on ne prend que la jaquette et le fond.
const images = (g) => {
  const url = (i) => i?.url_format?.replace('{formatter}', '').replace('{ext}', 'jpg') || null;
  return g ? { cover: url(g.vertical_cover), hero: url(g.background) } : {};
};

async function gogImages(fetch, game, steamId) {
  const release = releaseOf(game, steamId);
  const exact = release
    ? images((await gamesDb(fetch, `/platforms/${release[0]}/external_releases/${encodeURIComponent(release[1])}`))?.game)
    : {};
  if (exact.cover && exact.hero) return exact;
  // Rien ou fiche incomplète : recherche par titre, en exigeant le même nom.
  const title = ALIASES[norm(game.title)] || game.title;
  const items = (await gamesDb(fetch, `/games?title=${encodeURIComponent(title)}`))?.items || [];
  const same = items.filter((i) => i.type === 'game' && Object.values(i.title || {}).some((t) => norm(t) === norm(title)));
  const found = images(same.find((i) => i.background && i.vertical_cover) || same[0]);
  return { cover: exact.cover || found.cover, hero: exact.hero || found.hero };
}

// coverOnly : pour les jeux non installés, la bannière n'est cherchée qu'à l'ouverture de leur fiche.
async function findArt(fetch, game, dir, { coverOnly = false } = {}) {
  const art = { ...(game.art || {}) };
  if (game.artUrls) {
    art.cover ||= await download(fetch, game.artUrls.cover, dir);
  }
  let hit = null;
  if (!art.cover || (!coverOnly && (!art.hero || !art.logo))) {
    hit = game.appid ? { id: game.appid } : await steamSearch(fetch, game.title);
    if (hit) {
      art.cover ||= await download(fetch, `${CDN}/${hit.id}/library_600x900.jpg`, dir);
      if (!coverOnly) art.hero ||= await download(fetch, `${CDN}/${hit.id}/library_hero.jpg`, dir);
      art.header ||= (await download(fetch, `${CDN}/${hit.id}/header.jpg`, dir)) || (await download(fetch, hit.tiny_image, dir));
      if (!coverOnly) art.logo ||= await download(fetch, `${CDN}/${hit.id}/logo.png`, dir);
    }
  }
  if (!art.cover || (!coverOnly && !art.hero)) {
    const gog = await gogImages(fetch, game, hit?.id);
    art.cover ||= await download(fetch, gog.cover, dir);
    if (!coverOnly) art.hero ||= await download(fetch, gog.hero, dir);
  }
  // Bannière Epic en dernier recours : elle contient déjà le logo du jeu.
  if (!coverOnly && !art.hero && game.artUrls) {
    art.hero = await download(fetch, game.artUrls.hero, dir);
    art.titled = !!art.hero;
  }
  return art;
}

// Date de sortie, genres et note. Renvoie {} si le jeu est inconnu, et échoue si le service ne répond pas.
async function findMeta(fetch, game) {
  const ask = async (url) => {
    const r = await fetch(`${GAMESDB}${url}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok && r.status !== 404) throw new Error(`GamesDB ${r.status}`);
    return r.ok ? r.json() : null;
  };
  const release = releaseOf(game, game.appid);
  let found = release ? (await ask(`/platforms/${release[0]}/external_releases/${encodeURIComponent(release[1])}`))?.game : null;
  if (!found?.first_release_date && !found?.genres?.length) {
    const title = ALIASES[norm(game.title)] || game.title;
    const items = (await ask(`/games?title=${encodeURIComponent(title)}`))?.items || [];
    found = items.find((i) => i.type === 'game' && Object.values(i.title || {}).some((t) => norm(t) === norm(title))) || found;
  }
  return found
    ? {
        released: Date.parse(found.first_release_date) || null,
        genres: (found.genres || []).map((x) => x.name?.['*'] || x.name?.['en-US']).filter(Boolean),
        rating: found.aggregated_rating || null,
      }
    : {};
}

module.exports = { findArt, findMeta, releaseOf, steamSearch };
