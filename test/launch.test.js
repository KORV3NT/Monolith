'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseProducts, acknowledged, command } = require('../src/main/battlenet');
const { chooseMode } = require('../src/main/launcher');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-'));
const field = (n, data) => Buffer.concat([Buffer.from([(n << 3) | 2, data.length]), Buffer.from(data)]);
const product = (uid, dir) => field(1, Buffer.concat([field(1, uid), field(2, uid), field(3, field(1, dir))]));

test('lit les jeux Battle.net, sans l’agent ni le client', () => {
  const db = Buffer.concat([
    product('agent', 'c:/ProgramData/Battle.net/Agent'),
    product('bna', 'C:/Program Files (x86)/Battle.net'),
    product('wowf', 'C:/Games/World of Warcraft'),
    product('prometheus', 'C:/Games/Overwatch'),
  ]);
  assert.deepEqual(parseProducts(db), [
    { uid: 'wowf', dir: 'C:\\Games\\World of Warcraft' },
    { uid: 'prometheus', dir: 'C:\\Games\\Overwatch' },
  ]);
});
test('choisit la commande Battle.net', () => {
  assert.equal(command('wowf'), 'launch WoWF');
  assert.equal(command('prometheus'), 'launch Pro');
  assert.equal(command('nouveau_jeu'), 'launch_uid nouveau_jeu');
});
test('reconnaît dans le journal que Battle.net a pris le jeu en charge', () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, 'battle.net-1.log'),
    'D 2030-01-15 10:00:07.000000 [InstallInfo] {Main} Operation status changed: opType=Execute oldStatus=Off newStatus=Pending agentUid=wowf\n',
  );
  assert.equal(acknowledged('wowf', Date.parse('2030-01-15T10:00:00'), dir), true);
  assert.equal(acknowledged('wowf', Date.parse('2030-01-15T10:01:00'), dir), false);
  assert.equal(acknowledged('prometheus', 0, dir), false);
});
test('mode automatique', async () => {
  const dir = tmp(),
    exe = path.join(dir, 'Jeu.exe');
  fs.writeFileSync(exe, 'MZ sans rien');
  const steam = { source: 'steam', uri: 'steam://rungameid/1', exe };
  assert.equal(await chooseMode(steam, true), 'launcher'); // rien ne prouve qu'il se reconnecte
  fs.writeFileSync(path.join(dir, 'steam_appid.txt'), '1');
  assert.equal(await chooseMode(steam, true), 'direct');
  assert.equal(await chooseMode(steam, false), 'launcher'); // Steam fermé : il faut l'ouvrir
  fs.writeFileSync(exe, `MZ${'x'.repeat(2 << 20)}SteamAPI_RestartAppIfNecessary`);
  assert.equal(await chooseMode(steam, false), 'direct');
  assert.equal(await chooseMode({ source: 'battlenet', bnet: {}, exe }, true), 'launcher');
  assert.equal(await chooseMode({ source: 'epic', uri: 'x', exe }, true), 'launcher');
  assert.equal(await chooseMode({ source: 'epic', uri: 'x', exe, custom: true }, true), 'direct');
  assert.equal(await chooseMode({ source: 'epic', uri: 'x', exe, launchMode: 'direct' }, true), 'direct');
  assert.equal(await chooseMode({ source: 'disk', uri: null, exe }, true), 'direct');
});
test('identifie un jeu pour chercher ses images', () => {
  const { releaseOf } = require('../src/main/art');
  assert.deepEqual(releaseOf({ id: 'battlenet-1', bnet: { uid: 'wowf' } }), ['battlenet', 'wowf']);
  assert.deepEqual(releaseOf({ id: 'riot-league_of_legends-live' }), ['riot', 'league_of_legends']);
  assert.deepEqual(releaseOf({ id: 'epic-Sugar' }), ['epic', 'Sugar']);
  assert.deepEqual(releaseOf({ id: 'disk-1' }, 3527290), ['steam', 3527290]);
  assert.equal(releaseOf({ id: 'disk-1' }), null);
});
test('passe par le launcher officiel quand l’anti-triche ACE l’impose', async () => {
  const { pickExe } = require('../src/main/exe-picker');
  const root = path.join(tmp(), 'Super Jeu Infini');
  const add = (...p) => {
    const f = path.join(root, ...p);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'MZ');
    return f;
  };
  const game = add('SuperJeu', 'Binaries', 'Win64', 'UAGame.exe');
  const official = add('Launcher', 'super_jeu_infini_launcher.exe');
  add('Launcher', 'crash_launcher.exe');
  assert.equal((await pickExe(root, ['Super Jeu: Infini'])).official, false); // sans ACE, on évite le launcher
  add('SuperJeu', 'Binaries', 'Win64', 'AntiCheatExpert', 'ACE-Setup64.exe');
  const r = await pickExe(root, ['Super Jeu: Infini'], game);
  assert.equal(r.exe, official);
  assert.ok(r.procNames.includes('uagame') && !r.procNames.includes('ace-setup64'));
  fs.writeFileSync(path.join(path.dirname(official), 'steam_appid.txt'), '1');
  assert.equal(await chooseMode({ source: 'steam', uri: 'steam://rungameid/1', ...r }, true), 'launcher');
  assert.equal(await chooseMode({ source: 'disk', uri: null, ...r }, true), 'direct');
});
