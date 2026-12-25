'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { folderSize } = require('../src/main/sizes');
const { findMeta } = require('../src/main/art');

// Le fichier d'interface est un script de page : on l'évalue avec les quelques fonctions qu'il attend.
const ctx = vm.createContext({
  SOURCES: { steam: 'Steam', epic: 'Epic Games' },
  LOCALE: 'fr-FR',
  t: (s) => s,
  when: String,
  capitalize: String,
  ago: String,
  duration: String,
  plain: (s) => s.toLowerCase(),
  console,
});
vm.runInContext(
  `${fs.readFileSync(path.join(__dirname, '../src/ui/sorting.js'), 'utf8')}; this.api = { SORTS, GROUPS, sortGames, groupGames, mainGenre, fileSize };`,
  ctx,
);
const { SORTS, GROUPS, sortGames, groupGames, mainGenre, fileSize } = ctx.api;
const names = (l) => Array.from(l, (g) => g.title).join('');
const games = () => [
  { title: 'A', size: 5, source: 'steam' },
  { title: 'B', source: 'epic', favorite: true },
  { title: 'C', size: 9, source: 'steam' },
];

test('l’inconnu reste à la fin dans les deux sens', () => {
  assert.equal(names(sortGames(games(), { by: 'size', dir: 1 })), 'CAB');
  assert.equal(names(sortGames(games(), { by: 'size', dir: -1 })), 'ACB');
});
test('favoris en premier, et sens du titre', () => {
  assert.equal(names(sortGames(games(), { by: 'title', dir: 1, favFirst: true })), 'BAC');
  assert.equal(names(sortGames(games(), { by: 'title', dir: -1 })), 'CBA');
});
test('chaque critère et chaque regroupement accepte un jeu sans aucune information', () => {
  for (const by of Object.keys(SORTS)) assert.equal(sortGames(games(), { by, dir: 1 }).length, 3);
  for (const k of Object.keys(GROUPS))
    assert.equal(
      groupGames(games(), k).reduce((n, x) => n + x.games.length, 0),
      3,
    );
});
test('genre principal parlant, sinon le plus général', () => {
  assert.equal(mainGenre({ genres: ['Adventure', 'Indie', 'Shooter'] }), 'Shooter');
  assert.equal(mainGenre({ genres: ['Indie', 'Adventure'] }), 'Adventure');
  assert.equal(mainGenre({}), null);
});
test('tailles lisibles et mesurées', async () => {
  assert.equal(fileSize(45 * 1073741824), '45\u202fGo');
  assert.equal(fileSize(1.5 * 1073741824), '1,5\u202fGo');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-'));
  fs.mkdirSync(path.join(dir, 'a'));
  fs.writeFileSync(path.join(dir, 'x'), 'x'.repeat(100));
  fs.writeFileSync(path.join(dir, 'a', 'y'), 'y'.repeat(50));
  assert.equal(await folderSize(dir), 150);
  // Beaucoup de dossiers lus en même temps : aucun ajout ne doit se perdre.
  const many = fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-'));
  for (let d = 0; d < 30; d++) {
    fs.mkdirSync(path.join(many, `d${d}`));
    for (let f = 0; f < 10; f++) fs.writeFileSync(path.join(many, `d${d}`, `f${f}`), 'z'.repeat(10));
  }
  assert.equal(await folderSize(many), 3000);
});
test('informations : lit la fiche, distingue inconnu et panne', async () => {
  const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });
  const m = await findMeta(
    reply(200, {
      game: { first_release_date: '2022-02-25T00:00:00+0000', aggregated_rating: 96.9, genres: [{ name: { '*': 'Adventure' } }] },
    }),
    { id: 'steam-1', appid: '1', title: 'X' },
  );
  assert.deepEqual([new Date(m.released).getUTCFullYear(), m.rating, m.genres], [2022, 96.9, ['Adventure']]);
  assert.deepEqual(await findMeta(reply(404), { id: 'disk-1', title: 'X' }), {});
  await assert.rejects(findMeta(reply(503), { id: 'disk-1', title: 'X' }));
});
