'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseCommand, uninstallPlan, witness, isGone } = require('../src/main/uninstall');

const yes = () => true;
const plan = (game, entries = []) => uninstallPlan({ title: 'Mon jeu', root: 'D:\\Jeux\\Mon jeu', ...game }, entries, yes);
const entry = (key, uninstall, more = {}) => ({ key, name: 'Mon jeu', path: 'D:\\Jeux\\Mon jeu\\', uninstall, ...more });

test('lit les commandes de désinstallation de Windows', () => {
  assert.deepEqual(parseCommand('"C:\\Un dossier\\unins000.exe"', yes), { file: 'C:\\Un dossier\\unins000.exe', args: '' });
  assert.deepEqual(parseCommand('"C:\\A B\\u.exe" --uid=x --name="Mon jeu"', yes), {
    file: 'C:\\A B\\u.exe',
    args: '--uid=x --name="Mon jeu"',
  });
  assert.deepEqual(parseCommand('C:\\Program Files\\Jeu\\uninstall.exe -tmp', yes), {
    file: 'C:\\Program Files\\Jeu\\uninstall.exe',
    args: '-tmp',
  });
  assert.deepEqual(parseCommand('MsiExec.exe /I{ABC}', yes), { file: 'msiexec.exe', args: '/X{ABC}' });
  for (const line of ['', null, 'cmd /c del', '"relatif.exe"', '"C:\\script.bat"']) assert.equal(parseCommand(line, yes), null);
  assert.equal(
    parseCommand('"C:\\absent.exe"', () => false),
    null,
  );
});

test('Steam et Epic : leur propre fenêtre, qui demande confirmation', () => {
  assert.deepEqual(plan({ source: 'steam', id: 'steam-620', appid: '620' }), { uri: 'steam://uninstall/620', sure: true });
  const uri = 'com.epicgames.launcher://apps/a%3Ab%3Ac';
  assert.deepEqual(plan({ source: 'epic', id: 'epic-c', uri: `${uri}?action=launch&silent=true` }), {
    uri: `${uri}?action=uninstall`,
    sure: true,
  });
});

test('Ubisoft et EA : Monolith demande confirmation', () => {
  assert.deepEqual(plan({ source: 'ubisoft', id: 'ubisoft-720' }), { uri: 'uplay://uninstall/720', sure: false });
  assert.equal(plan({ source: 'ea', id: 'ea-1' }, [entry('{X}', '"C:\\EA\\Cleanup.exe" uninstall_game')]).sure, false);
});

test('GOG : le jeu, pas son extension rangée dans le même dossier', () => {
  const entries = [entry('222_is1', '"D:\\unins001.exe"'), entry('111_is1', '"D:\\unins000.exe"')];
  assert.deepEqual(plan({ source: 'gog', id: 'gog-111' }, entries), { file: 'D:\\unins000.exe', args: '', sure: true });
});

test('Battle.net et Riot : reconnus par leur identifiant exact', () => {
  const bnet = [entry('a', '"C:\\B.exe" --uid=wow_classic --x', { path: '' }), entry('b', '"C:\\B.exe" --uid=wow --x', { path: '' })];
  assert.equal(plan({ source: 'battlenet', id: 'x', bnet: { uid: 'wow' } }, bnet).args, '--uid=wow --x');
  // Pas de désinstalleur déclaré : la page du jeu, où se trouve l'option.
  assert.deepEqual(plan({ source: 'battlenet', id: 'x', bnet: { uid: 'prometheus' } }, bnet), {
    uri: 'battlenet://Pro',
    sure: true,
    kind: 'page',
  });
  const riot = [entry('v', '"C:\\R.exe" --uninstall-product=valorant --uninstall-patchline=live')];
  assert.equal(plan({ source: 'riot', id: 'riot-valorant-live' }, riot).sure, true);
  assert.equal(plan({ source: 'riot', id: 'riot-valorant-pbe' }, riot), null);
});

test('jeu sans launcher : seulement un désinstalleur déclaré pour ce dossier précis', () => {
  const game = { source: 'disk', id: 'disk-1' };
  assert.equal(plan(game), null);
  assert.equal(plan(game, [entry('x', '"C:\\u.exe"', { path: 'D:\\Jeux' })]), null);
  assert.equal(plan({ ...game, root: 'D:\\' }, [entry('x', '"C:\\u.exe"', { path: 'D:\\' })]), null);
  assert.equal(plan(game, [entry('x', '"C:\\u.exe"', { path: 'd:/jeux/mon jeu/' })]).sure, false);
  assert.equal(plan(game, [entry('x', '"C:\\a.exe"', { name: 'Outil' }), entry('y', '"C:\\b.exe"')]).file, 'C:\\b.exe');
});

test('un jeu n’a disparu que si son disque est toujours là', () => {
  const game = { root: 'D:\\Jeux\\X', exe: 'D:\\Jeux\\X\\bin\\x.exe' };
  assert.equal(witness(game), game.exe);
  assert.equal(witness({ ...game, exe: 'C:\\Launcher\\client.exe' }), game.root);
  assert.equal(
    isGone(game.exe, (p) => p === 'D:\\'),
    true,
  );
  assert.equal(
    isGone(game.exe, () => false),
    false,
  );
  assert.equal(isGone(game.exe, yes), false);
});
