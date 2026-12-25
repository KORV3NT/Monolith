'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DEFAULT_SETTINGS } = require('../src/main/store');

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
  Object.assign(s, { theme: 'prune', colors: { accent: '#ff0000' }, cardWidth: 300, view: 'list' });
  assert.equal(isCustomized(s), true);
  s = go(s, 'cinema');
  assert.deepEqual([s.theme, s.colors, s.cardWidth], ['nuit', {}, 170]); // le design suivant n'hérite de rien
  assert.equal(s.view, 'list'); // ce qui n'appartient pas au design ne bouge pas
  s = go(go(s, 'verre'), 'galerie');
  assert.deepEqual([s.theme, s.colors, s.cardWidth], ['prune', { accent: '#ff0000' }, 300]);
  Object.assign(s, plain(originalLook('galerie')));
  assert.equal(isCustomized(s), false);
  assert.equal(go(go(s, 'cinema'), 'galerie').theme, 'craie');
});
test('les réglages de départ sont ceux du design Cinéma', () => assert.equal(isCustomized(DEFAULT_SETTINGS), false));
