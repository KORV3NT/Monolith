'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DEFAULT_SETTINGS, ONCE_SHARED, Store } = require('../src/main/store');

const ctx = vm.createContext({ t: (s) => s });
vm.runInContext(
  `${fs.readFileSync(path.join(__dirname, '../src/ui/themes.js'), 'utf8')}; this.api = { DESIGNS, switchDesign, isCustomized, originalLook };`,
  ctx,
);
const { DESIGNS, switchDesign, isCustomized, originalLook } = ctx.api;
const plain = (x) => JSON.parse(JSON.stringify(x));
const go = (s, design) => ({ ...s, ...plain(switchDesign(s, design)) });

test('chaque design garde ses modifications', () => {
  let s = go(structuredClone(DEFAULT_SETTINGS), 'galerie');
  assert.equal(s.theme, DESIGNS.galerie.set.theme);
  assert.equal(isCustomized(s), false);
  Object.assign(s, { theme: 'prune', colors: { accent: '#ff0000' }, cardWidth: 300, view: 'list', scanOnStart: false });
  assert.equal(isCustomized(s), true);
  s = go(s, 'cinema');
  assert.deepEqual([s.theme, s.colors, s.cardWidth], ['nuit', {}, 170]); // le design suivant n'hérite de rien
  assert.equal(s.view, 'grid');
  assert.equal(s.scanOnStart, false); // ce qui n'appartient pas au design ne bouge pas
  s = go(go(s, 'verre'), 'galerie');
  assert.deepEqual([s.theme, s.colors, s.cardWidth, s.view], ['prune', { accent: '#ff0000' }, 300, 'list']);
  Object.assign(s, plain(originalLook('galerie')));
  assert.equal(isCustomized(s), false);
  assert.equal(go(go(s, 'cinema'), 'galerie').theme, 'craie');
});
test('les réglages de départ sont ceux du design Cinéma', () => assert.equal(isCustomized(DEFAULT_SETTINGS), false));
test('les designs n’ont aucun réglage d’apparence en commun', () => {
  const code = fs.readFileSync(path.join(__dirname, '../src/ui/settings.js'), 'utf8');
  const pages = code.slice(code.indexOf('  design: {\n'), code.indexOf('  accounts: {\n'));
  const keys = [...pages.matchAll(/\b(?:toggle|choice|range|fontRow)\(\s*'(\w+)'/g)].map((m) => m[1]);
  assert.ok(keys.length > 18);
  for (const design of Object.keys(DESIGNS)) {
    const own = Object.keys(originalLook(design));
    assert.deepEqual(
      [...new Set(keys)].filter((k) => !own.includes(k)),
      [],
    );
    assert.deepEqual(
      own.filter((k) => !(k in DEFAULT_SETTINGS)),
      [],
    );
  }
});
test('à la mise à jour, chaque design garde ce qu’on y voyait', () => {
  assert.deepEqual(
    ONCE_SHARED.filter((k) => !(k in originalLook('cinema'))),
    [],
  );
  const read = (d) => Store.prototype.sanitize(d).settings;
  const old = { design: 'verre', uiScale: 110, showClock: false, view: 'list', looks: { cinema: { theme: 'prune' } } };
  let s = read({ version: 1, settings: structuredClone(old) });
  for (const design of ['cinema', 'galerie', 'verre']) {
    s = go(s, design);
    assert.deepEqual([s.uiScale, s.showClock, s.view], [110, false, 'list']);
  }
  assert.equal(go(s, 'cinema').theme, 'prune');
  s = read({ version: 2, settings: structuredClone(old) }); // déjà séparés : rien n'est recopié
  assert.equal(go(s, 'galerie').uiScale, 100);
  assert.equal(go(go(s, 'galerie'), 'verre').uiScale, 110);
});
