'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { releaseNotes } = require('../scripts/release-notes');

test('extrait uniquement les notes de la version demandée', () => {
  const log = '# X\n\n## [À venir]\n\n## [1.1.0] - 2027-01-01\n\n- Nouveau\n\n## [1.0.0] - 2026-12-25\n\n- Premier\n';
  assert.equal(releaseNotes(log, '1.1.0'), '- Nouveau\n');
  assert.equal(releaseNotes(log, '1.0.0'), '- Premier\n');
  assert.throws(() => releaseNotes(log, '2.0.0'), /Aucune section/);
});
test('la version actuelle a ses notes', () => {
  const { version } = require('../package.json');
  assert.ok(releaseNotes(fs.readFileSync(path.join(__dirname, '../CHANGELOG.md'), 'utf8'), version).length > 20);
});
