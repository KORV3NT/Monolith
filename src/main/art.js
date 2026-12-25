'use strict';
// Jaquettes manquantes : catalogue Epic local, puis recherche publique du magasin Steam (titre du jeu uniquement).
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
  const file = path.join(dir, `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}.${type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'}`);
  await fsp.writeFile(file, buf);
  return file;
}

async function steamSearch(fetch, title) {
  const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=french&cc=FR`, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r?.ok) return null;
  const items = (await r.json().catch(() => null))?.items || [];
  const n = norm(title);
  // Correspondance stricte : mieux vaut aucune jaquette que celle d'un autre jeu.
  return items.find((i) => norm(i.name) === n) || items.find((i) => n.length >= 6 && norm(i.name).startsWith(n)) || null;
}

async function findArt(fetch, game, dir) {
  const art = { ...(game.art || {}) };
  if (game.artUrls) {
    art.cover ||= await download(fetch, game.artUrls.cover, dir);
  }
  if (!art.cover || !art.hero || !art.logo) {
    const hit = game.appid ? { id: game.appid } : await steamSearch(fetch, game.title);
    if (hit) {
      art.cover ||= await download(fetch, `${CDN}/${hit.id}/library_600x900.jpg`, dir);
      art.hero ||= await download(fetch, `${CDN}/${hit.id}/library_hero.jpg`, dir);
      art.header ||= await download(fetch, `${CDN}/${hit.id}/header.jpg`, dir) || await download(fetch, hit.tiny_image, dir);
      art.logo ||= await download(fetch, `${CDN}/${hit.id}/logo.png`, dir);
    }
  }
  // Bannière Epic en dernier recours : elle contient déjà le logo du jeu.
  if (!art.hero && game.artUrls) { art.hero = await download(fetch, game.artUrls.hero, dir); art.titled = !!art.hero; }
  return art;
}

module.exports = { findArt };
