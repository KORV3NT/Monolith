'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gogOwned, steamOwned, steamAccount, validKey } = require('../src/main/library');

const steamDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-'));
  fs.mkdirSync(path.join(dir, 'config'));
  fs.writeFileSync(
    path.join(dir, 'config', 'loginusers.vdf'),
    '"users" { "76561190000000001" { "Timestamp" "5" } "76561190000000002" { "MostRecent" "1" "Timestamp" "3" } }',
  );
  return dir;
};
const KEY = 'A'.repeat(32);
const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

test('choisit le dernier compte Steam utilisé', () => assert.equal(steamAccount(steamDir()), '76561190000000002'));
test('reconnaît la forme d’une clé', () => {
  assert.ok(validKey(KEY));
  assert.ok(!validKey('abc'));
  assert.ok(!validKey(`${KEY}Z`));
});
test('la clé Steam n’apparaît jamais dans l’adresse', async () => {
  let seen;
  const games = await steamOwned(
    async (u, o) => {
      seen = { u, o };
      return reply(200, {
        response: {
          games: [
            { appid: 220, name: 'Half-Life 2', playtime_forever: 90, rtime_last_played: 1000 },
            { appid: 228980, name: 'Redistributables' },
          ],
        },
      })();
    },
    { key: KEY, steamDir: steamDir() },
  );
  assert.ok(!seen.u.includes(KEY));
  assert.equal(seen.o.headers['x-webapi-key'], KEY);
  assert.equal(games.length, 1);
  assert.deepEqual(
    [games[0].id, games[0].installUri, games[0].played],
    ['steam-220', 'steam://install/220', { seconds: 5400, last: 1000000 }],
  );
});
test('explique les erreurs de Steam, sans citer la clé', async () => {
  for (const [r, re] of [
    [reply(403), /refuses/],
    [reply(500), /error/],
    [reply(200, { response: {} }), /no games/],
    [
      async () => {
        throw new Error('x');
      },
      /connection/,
    ],
  ]) {
    await assert.rejects(steamOwned(r, { key: KEY, steamDir: steamDir() }), (e) => re.test(e.message) && !e.message.includes(KEY));
  }
});
test('GOG : écarte DLC, packs et codes de réduction', () => {
  const { DatabaseSync } = require('node:sqlite');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-')), 'g.db'),
    db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE LibraryReleases(releaseKey TEXT); CREATE TABLE GamePieceTypes(id INTEGER, type TEXT); CREATE TABLE GamePieces(releaseKey TEXT, gamePieceTypeId INTEGER, value TEXT); INSERT INTO GamePieceTypes VALUES (1,'title'),(2,'dlcs');",
  );
  const add = (k, t) => {
    db.prepare('INSERT INTO LibraryReleases VALUES (?)').run(k);
    db.prepare('INSERT INTO GamePieces VALUES (?,1,?)').run(k, JSON.stringify({ title: t }));
  };
  add('gog_1', 'Jeu');
  add('gog_2', 'Extension');
  add('gog_3', 'X - discount code');
  add('gog_4', 'Jeu & Extension Bundle');
  add('steam_5', 'Autre');
  db.prepare('INSERT INTO GamePieces VALUES (?,2,?)').run('gog_1', '{"dlcs":["gog_2"]}');
  db.close();
  assert.deepEqual(
    gogOwned(file).map((g) => g.id),
    ['gog-1'],
  );
});
