'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { problems } = require('../scripts/check-locales');
const { LANGUAGES, createTranslator } = require('../src/ui/i18n');

const translator = (lang) => createTranslator(lang, require(`../src/locales/${lang}.json`), require('../src/locales/en.json'));

test('chaque texte est traduit dans toutes les langues', () => assert.deepEqual(problems(), []));
test('accorde selon les règles de chaque langue', () => {
  const games = (lang, n) => translator(lang)('{n} games', { n });
  assert.deepEqual([games('en', 1), games('en', 2)], ['1 game', '2 games']);
  assert.deepEqual([games('fr', 0), games('fr', 2)], ['0 jeu', '2 jeux']);
  assert.deepEqual([games('ru', 1), games('ru', 3), games('ru', 5), games('ru', 21)], ['1 игра', '3 игры', '5 игр', '21 игра']);
});
test('distingue les homonymes et retombe sur l’anglais', () => {
  assert.equal(translator('en')('Hidden|menu'), 'Hidden');
  assert.notEqual(translator('fr')('Hidden|menu'), translator('fr')('Hidden'));
  assert.equal(translator('de')('Not translated yet {x}', { x: 'ok' }), 'Not translated yet ok');
});
test('l’anglais est la langue par défaut, une ancienne bibliothèque reste en français', () => {
  const { DEFAULT_SETTINGS, Store } = require('../src/main/store');
  assert.equal(DEFAULT_SETTINGS.language, 'en');
  assert.equal(Object.keys(LANGUAGES)[0], 'en');
  const language = (settings) => Store.prototype.sanitize({ settings }).settings.language;
  assert.equal(language(undefined), 'en');
  assert.equal(language({ design: 'verre' }), 'fr');
  assert.equal(language({ design: 'verre', language: 'de' }), 'de');
});
