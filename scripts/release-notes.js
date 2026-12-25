'use strict';
// Extrait du changelog les notes d'une version, et vérifie que l'étiquette et package.json concordent.
// node scripts/release-notes.js v1.0.0 notes.md
const fs = require('node:fs');
const path = require('node:path');

function releaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) throw new Error(`Aucune section « ${version} » dans CHANGELOG.md.`);
  const length = lines.slice(start + 1).findIndex((l) => l.startsWith('## '));
  const notes = lines
    .slice(start + 1, length < 0 ? undefined : start + 1 + length)
    .join('\n')
    .trim();
  if (!notes) throw new Error(`La section « ${version} » de CHANGELOG.md est vide.`);
  return `${notes}\n`;
}

module.exports = { releaseNotes };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const [tag, output] = process.argv.slice(2);
  const { version } = require('../package.json');
  try {
    if (tag !== `v${version}`) throw new Error(`L'étiquette « ${tag} » ne correspond pas à la version ${version} de package.json.`);
    fs.writeFileSync(output, releaseNotes(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), version));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
