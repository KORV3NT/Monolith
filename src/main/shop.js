'use strict';
// Page boutique d'un jeu : l'adresse que son launcher sait ouvrir, et celle du site pour qui n'a pas ce launcher.
const fsp = require('node:fs/promises');
const path = require('node:path');
const { steamSearch } = require('./art');
const { command } = require('./battlenet');
const { norm } = require('./exe-picker');

const EPIC_SLUGS = path.join(process.env.LOCALAPPDATA || '', 'com.epicgames.eglv2', 'cache', 'prod', 'product-mapping-cache.json');

// Jeux distribués par leur seul éditeur : aucune boutique, on montre leur site.
const SITES = {
  valorant: 'https://playvalorant.com',
  leagueoflegends: 'https://www.leagueoflegends.com',
  legendsofruneterra: 'https://playruneterra.com',
  '2xko': 'https://2xko.riotgames.com',
  minecraftlauncher: 'https://www.minecraft.net',
  fivem: 'https://fivem.net',
  redm: 'https://redm.net',
  escapefromtarkov: 'https://www.escapefromtarkov.com',
};
const PUBLISHER_SITES = { riot: 'https://www.riotgames.com' };

async function json(fetch, url, body) {
  const post = body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const r = await fetch(url, { ...post, signal: AbortSignal.timeout(8000) }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
}

const steamPage = (id) => ({ app: `steam://store/${id}`, web: `https://store.steampowered.com/app/${id}` });

// Jeu sans boutique connue : sa page Steam s'il y est sous le même nom, sinon la recherche Steam.
async function byTitle(game, { fetch }) {
  const hit = await steamSearch(fetch, game.title);
  if (hit) return steamPage(hit.id);
  const web = `https://store.steampowered.com/search/?term=${encodeURIComponent(game.title)}`;
  return { app: `steam://openurl/${web}`, web, kind: 'search' };
}

// Nom de la page d'un jeu Epic : cache de son launcher, puis boutique, puis ancienne liste publique (incomplète).
async function epicSlug(space, { fetch, epicSlugs = EPIC_SLUGS }) {
  const local = await fsp
    .readFile(epicSlugs, 'utf8')
    .then(JSON.parse)
    .catch(() => null);
  if (local?.mapping?.[space]) return local.mapping[space];
  const store = await json(fetch, 'https://store.epicgames.com/graphql', {
    query: 'query($space:String!){Catalog{catalogNs(namespace:$space){mappings(pageType:"productHome"){pageSlug}}}}',
    variables: { space },
  });
  const slug = store?.data?.Catalog?.catalogNs?.mappings?.[0]?.pageSlug;
  return slug || (await json(fetch, 'https://store-content.ak.epicgames.com/api/content/productmapping'))?.[space];
}

async function epic(game, options) {
  const ids = (game.uri || game.installUri || '').match(/\/apps\/([^?]+)/)?.[1];
  const slug = ids && (await epicSlug(decodeURIComponent(ids).split(':')[0], options));
  if (/^[\w-]+$/.test(slug || ''))
    return { app: `com.epicgames.launcher://store/product/${slug}`, web: `https://store.epicgames.com/p/${slug}` };
  // Le launcher ignore les recherches : il s'ouvre sur l'accueil de sa boutique.
  return {
    app: 'com.epicgames.launcher://store',
    web: `https://store.epicgames.com/browse?q=${encodeURIComponent(game.title)}`,
    kind: 'home',
  };
}

async function gog(game, { fetch }) {
  const page = (await json(fetch, `https://api.gog.com/products/${game.id.slice(4)}`))?.links?.product_card;
  const found = /^https:\/\/www\.gog\.com\//.test(page || '');
  const web = found ? page : `https://www.gog.com/games?query=${encodeURIComponent(game.title)}`;
  return { app: `goggalaxy://openStoreUrl/${web}`, web, kind: found ? undefined : 'search' };
}

async function xbox(game, { fetch }) {
  const config = await fsp.readFile(path.join(game.root || '', 'MicrosoftGame.config'), 'utf8').catch(() => '');
  // Certains jeux y laissent une valeur d'exemple.
  let id = config.match(/<StoreId>\s*(9[A-Z0-9]{11})\s*</i)?.[1];
  if (!id && game.aumid) {
    const found = await json(
      fetch,
      `https://displaycatalog.mp.microsoft.com/v7.0/products/lookup?alternateId=PackageFamilyName&Value=${encodeURIComponent(game.aumid.split('!')[0])}&market=US&languages=en-US`,
    );
    id = found?.Products?.[0]?.ProductId;
  }
  if (/^\w{12}$/.test(id || '')) return { app: `msxbox://game/?productId=${id}`, web: `https://www.xbox.com/games/store/x/${id}` };
  return { web: `https://www.xbox.com/search?q=${encodeURIComponent(game.title)}`, kind: 'search' };
}

const SHOPS = {
  steam: (game) => steamPage(game.appid || game.id.slice(6)),
  epic,
  gog,
  xbox,
  // Battle.net présente et vend chaque jeu sur sa propre page, dans l'application.
  battlenet(game) {
    const code = game.bnet && command(game.bnet.uid).match(/^launch (\S+)/)?.[1];
    return { app: `battlenet://${code || ''}`, web: 'https://shop.battle.net', kind: code ? undefined : 'home' };
  },
  // Ces deux launchers ne savent pas ouvrir la page d'un jeu précis.
  ea: () => ({ app: 'origin2://store/open/', web: 'https://www.ea.com/games', kind: 'home' }),
  ubisoft: (game) => ({ web: `https://store.ubisoft.com/search?q=${encodeURIComponent(game.title)}`, kind: 'search' }),
};

// { app, web, kind } ; kind : « search » pour une recherche, « home » pour l'accueil de la boutique, sinon la page du jeu
async function shopLinks(game, options) {
  const site = SITES[norm(game.title)] || PUBLISHER_SITES[game.source];
  if (site && ['riot', 'autre'].includes(game.source)) return { web: site };
  return (SHOPS[game.source] || byTitle)(game, options);
}

module.exports = { shopLinks };
