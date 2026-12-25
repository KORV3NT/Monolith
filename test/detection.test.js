'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { prettyTitle, signals, gameRoot } = require('../src/main/scanner');
const { scoreExe, acronyms } = require('../src/main/exe-picker');

test('nettoie les titres', () => {
  assert.equal(prettyTitle('Subnautica (v1.2.3)', true), 'Subnautica');
  assert.equal(prettyTitle('eFootball™'), 'eFootball');
  assert.equal(prettyTitle('MonSuperJeu', true), 'Mon Super Jeu');
  assert.equal(prettyTitle('Red Dead Redemption 2', true), 'Red Dead Redemption 2');
});
test('remonte à la racine du jeu', () => {
  assert.equal(gameRoot('D:\\Jeux\\Foo\\Foo\\Binaries\\Win64'), 'D:\\Jeux\\Foo');
  assert.equal(gameRoot('D:\\Jeux\\Foo\\bin\\x64'), 'D:\\Jeux\\Foo');
  assert.equal(gameRoot('D:\\bin'), 'D:\\bin');
});
test('reconnaît les moteurs, ignore le reste', () => {
  assert.ok(signals(['peak.exe'], ['peak_data']).score >= 5);
  assert.ok(signals(['wow.exe', '.build.info'], []).score >= 5);
  // Reconnu dès la racine, sans dépendre de l'ordre de lecture des sous-dossiers.
  assert.ok(signals(['mon jeu.exe'], ['engine', 'monprojet']).score >= 5);
  assert.equal(signals(['notepad.exe', 'readme.txt'], ['docs']).score, 0);
});
test('classe les exécutables', () => {
  const e = (base, size = 5e7, depth = 0) => ({ base, size, depth, path: `C:\\x\\${base}.exe` });
  assert.ok(acronyms('Crusader Kings III').includes('ck3'));
  assert.equal(scoreExe(e('UnityCrashHandler64'), ['PEAK']), -Infinity);
  assert.ok(scoreExe(e('RDR2'), ['Red Dead Redemption 2']) > scoreExe(e('PlayRDR'), ['Red Dead Redemption 2']));
});
