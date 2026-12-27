'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/main/store');
const { splitArgs } = require('../src/main/launcher');

const fresh = () => new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-')));

test('les choix de l’utilisateur survivent à un nouveau scan et au redémarrage', () => {
  const s = fresh();
  s.data.games = [{ id: 'a', title: 'Ancien' }];
  s.edit(['a'], { title: 'Mon titre', favorite: true });
  s.data.games = [{ id: 'a', title: 'Rescanné' }];
  s.flush();
  const again = new Store(s.dir);
  assert.equal(again.game('a').title, 'Mon titre');
  again.edit(['a'], { title: null });
  assert.equal(again.game('a').title, 'Rescanné');
});
test('supprimer un dossier remonte son contenu', () => {
  const s = fresh();
  const a = s.saveFolder({ name: 'A' }),
    b = s.saveFolder({ name: 'B', parent: a.id }),
    c = s.saveFolder({ name: 'C', parent: b.id });
  s.edit(['g'], { folder: b.id });
  s.deleteFolder(b.id);
  assert.equal(s.data.edits.g.folder, a.id);
  assert.equal(s.data.folders.find((f) => f.id === c.id).parent, a.id);
  s.flush();
});
test('un jeu qui change d’identifiant garde ses réglages et son temps', () => {
  const s = fresh();
  s.edit(['disk-1'], { favorite: true, title: 'RL' });
  s.data.stats['disk-1'] = { pending: [100], last: 5 };
  s.data.stats['epic-1'] = { pending: [], launcher: { seconds: 900, last: 3 } };
  s.transfer('disk-1', 'epic-1');
  assert.deepEqual(s.data.edits, { 'epic-1': { favorite: true, title: 'RL' } });
  assert.deepEqual(s.data.stats, { 'epic-1': { pending: [{ s: 100, base: 900 }], launcher: { seconds: 900, last: 3 }, last: 5 } });
  s.flush();
});
test('refuse les boucles de dossiers', () => {
  const s = fresh();
  const a = s.saveFolder({ name: 'A' }),
    b = s.saveFolder({ name: 'B', parent: a.id });
  assert.equal(s.saveFolder({ ...a, parent: b.id }), null);
  s.flush();
});
test('récupère la copie de secours si le fichier est abîmé', () => {
  const s = fresh();
  s.data.manual = [{ id: 'm' }];
  s.flush();
  s.flush();
  fs.writeFileSync(s.file, '{cassé');
  assert.equal(new Store(s.dir).data.manual.length, 1);
});
test('découpe les arguments', () => assert.deepEqual(splitArgs('-w 1920 -mod="mes mods" "a b"'), ['-w', '1920', '-mod=mes mods', 'a b']));
test('le fond, autrefois commun, est rangé dans chaque design', () => {
  const read = (settings) => Store.prototype.sanitize({ settings }).settings;
  const looks = { verre: { theme: 'lagon' }, galerie: {} };
  let s = read({ design: 'cinema', gameBackdrop: false, background: 'moi.png', looks });
  assert.deepEqual([s.backdrop, s.background, s.gameBackdrop], ['image', 'moi.png', undefined]);
  assert.deepEqual(s.looks.verre, { theme: 'lagon', backdrop: 'image', background: 'moi.png' });
  assert.equal(s.looks.galerie.backdrop, 'none'); // aucun fond ne s'y voyait
  assert.equal(read({ design: 'galerie', gameBackdrop: true }).backdrop, 'none');
  assert.equal(read({ design: 'verre', gameBackdrop: true }).backdrop, 'game');
  assert.equal(read({ design: 'verre', gameBackdrop: false }).backdrop, 'none');
  s = read({ design: 'galerie', backdrop: 'game' }); // déjà rangé : on n'y touche plus
  assert.equal(s.backdrop, 'game');
  assert.equal(Store.prototype.sanitize({}).settings.backdrop, 'game');
});
