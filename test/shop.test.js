'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { shopLinks } = require('../src/main/shop');

// Faux service : { morceau d'adresse: réponse }. Toute autre demande échoue, comme sans connexion.
const service = (answers) => {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    const key = Object.keys(answers).find((k) => url.includes(k));
    if (!key) throw new Error('hors ligne');
    return { ok: true, json: async () => answers[key] };
  };
  return { fetch, asked };
};
const offline = service({}).fetch;
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-shop-'));

test('Steam : la page du jeu, sans rien demander en ligne', async () => {
  const { fetch, asked } = service({});
  const links = await shopLinks({ id: 'steam-620', source: 'steam', appid: '620', title: 'Portal 2' }, { fetch });
  assert.equal(links.app, 'steam://store/620');
  assert.equal(links.web, 'https://store.steampowered.com/app/620');
  assert.deepEqual(asked, []);
});

test('Epic : page trouvée dans le launcher, puis sur la boutique, puis dans l’ancienne liste, sinon l’accueil', async () => {
  const epicSlugs = path.join(temp(), 'slugs.json');
  fs.writeFileSync(epicSlugs, JSON.stringify({ mapping: { espace1: 'jeu-un' } }));
  const at = (space, fetch) =>
    shopLinks(
      { id: 'epic-x', source: 'epic', title: 'Jeu & Co', installUri: `com.epicgames.launcher://apps/${space}%3Aitem%3Aapp?action=install` },
      { fetch, epicSlugs },
    );
  const store = (slug) => ({ graphql: { data: { Catalog: { catalogNs: { mappings: slug ? [{ pageSlug: slug }] : [] } } } } });
  const list = { productmapping: { espace3: 'jeu-trois' } };
  assert.equal((await at('espace1', offline)).app, 'com.epicgames.launcher://store/product/jeu-un');
  assert.equal((await at('espace2', service(store('jeu-deux-c66369')).fetch)).web, 'https://store.epicgames.com/p/jeu-deux-c66369');
  assert.equal((await at('espace3', service({ ...store(), ...list }).fetch)).app, 'com.epicgames.launcher://store/product/jeu-trois');
  for (const fetch of [offline, service(store('../autre?x=1')).fetch]) {
    const links = await at('inconnu', fetch);
    assert.deepEqual([links.app, links.kind], ['com.epicgames.launcher://store', 'home']);
    assert.equal(links.web, 'https://store.epicgames.com/browse?q=Jeu%20%26%20Co');
  }
});

test('GOG : page officielle du produit, recherche si le jeu a été retiré ou si l’adresse est étrangère', async () => {
  const game = { id: 'gog-123', source: 'gog', title: 'Mon jeu' };
  const card = (url) => service({ 'products/123': { links: { product_card: url } } }).fetch;
  const links = await shopLinks(game, { fetch: card('https://www.gog.com/game/mon_jeu') });
  assert.equal(links.app, 'goggalaxy://openStoreUrl/https://www.gog.com/game/mon_jeu');
  for (const fetch of [offline, card('https://www.gog.com.exemple.net/')]) {
    const other = await shopLinks(game, { fetch });
    assert.equal(other.kind, 'search');
    assert.equal(other.web, 'https://www.gog.com/games?query=Mon%20jeu');
  }
});

test('Xbox : numéro du dossier du jeu, ou du catalogue s’il manque', async () => {
  const root = temp(),
    write = (id) => fs.writeFileSync(path.join(root, 'MicrosoftGame.config'), `<Game><StoreId>${id}</StoreId></Game>`),
    game = { id: 'xbox-1', source: 'xbox', title: 'Mon jeu', root, aumid: 'Editeur.Jeu_abc!App' };
  write('9ABCDEFGH123');
  assert.equal((await shopLinks(game, { fetch: offline })).app, 'msxbox://game/?productId=9ABCDEFGH123');
  write('**REPLACE WITH STOREID**');
  const { fetch, asked } = service({ displaycatalog: { Products: [{ ProductId: '9ZZZZZZZZ999' }] } });
  assert.equal((await shopLinks(game, { fetch })).app, 'msxbox://game/?productId=9ZZZZZZZZ999');
  assert.match(asked[0], /Value=Editeur\.Jeu_abc&/);
  assert.equal((await shopLinks(game, { fetch: offline })).kind, 'search');
});

test('Battle.net, EA, Ubisoft et éditeurs sans boutique', async () => {
  const at = (game) => shopLinks({ id: 'x', title: 'Mon jeu', ...game }, { fetch: offline });
  assert.equal((await at({ source: 'battlenet', bnet: { uid: 'prometheus' } })).app, 'battlenet://Pro');
  assert.equal((await at({ source: 'battlenet', bnet: { uid: 'nouveau' } })).kind, 'home');
  assert.equal((await at({ source: 'ea' })).kind, 'home');
  assert.equal((await at({ source: 'ubisoft' })).web, 'https://store.ubisoft.com/search?q=Mon%20jeu');
  assert.deepEqual(await at({ source: 'riot', title: 'VALORANT' }), { web: 'https://playvalorant.com' });
});

test('Jeu sans launcher : page Steam du même nom, sinon recherche Steam', async () => {
  const game = { id: 'disk-1', source: 'disk', title: 'Mon jeu' };
  const { fetch } = service({
    storesearch: {
      items: [
        { id: 5, name: 'Un autre' },
        { id: 7, name: 'Mon Jeu' },
      ],
    },
  });
  assert.equal((await shopLinks(game, { fetch })).app, 'steam://store/7');
  const links = await shopLinks(game, { fetch: offline });
  assert.equal(links.kind, 'search');
  assert.equal(links.app, 'steam://openurl/https://store.steampowered.com/search/?term=Mon%20jeu');
});
