'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findUpdate, downloadSetup, isNewer, readNotes } = require('../src/main/updater');

const CONTENT = Buffer.from('installateur '.repeat(20000));
const SHA = crypto.createHash('sha256').update(CONTENT).digest('hex');
const URL_OK = 'https://github.com/KORV3NT/Monolith/releases/download/v2.0.0/Monolith-Setup-2.0.0.exe';
const release = (asset = {}, more = {}) => ({
  tag_name: 'v2.0.0',
  body: '### Added\n\n- Une **nouveauté**.\n',
  assets: [
    { name: 'Monolith-Portable-2.0.0.zip', digest: `sha256:${'0'.repeat(64)}`, size: 5, browser_download_url: 'https://github.com/x' },
    { name: 'Monolith-Setup-2.0.0.exe', digest: `sha256:${SHA}`, size: CONTENT.length, browser_download_url: URL_OK, ...asset },
  ],
  ...more,
});
const answer = (data) => async () => ({ ok: true, json: async () => data });
const update = { version: '2.0.0', setup: { url: URL_OK, size: CONTENT.length, sha256: SHA } };
const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'monolith-update-')), 'update');

test('compare les versions nombre par nombre', () => {
  assert.ok(isNewer('v1.0.10', '1.0.9'));
  assert.ok(isNewer('2.0.0', '1.9.9'));
  for (const v of ['1.0.9', '1.0.8', '0.9.99', 'v1.1.0-beta', '', undefined]) assert.equal(isNewer(v, '1.0.9'), false);
});

test('lit les nouveautés sans leur mise en forme', () => {
  const body = '### Added\r\n\r\n- **Un** `bouton`,\r\n  sur deux lignes.\r\n- Voir [la page](https://exemple.net).\r\n\r\n### Fixed\r\n';
  assert.deepEqual(readNotes(body), ['Un bouton, sur deux lignes.', 'Voir la page.']);
  assert.deepEqual(readNotes(null), []);
});

test('annonce seulement une version plus récente', async () => {
  assert.deepEqual(await findUpdate(answer(release()), '1.0.2'), { ...update, notes: ['Une nouveauté.'] });
  assert.equal(await findUpdate(answer(release()), '2.0.0'), null);
  assert.equal(await findUpdate(answer(release()), '3.0.0'), null);
  await assert.rejects(findUpdate(answer({ message: 'rate limit' }), '1.0.2'));
  await assert.rejects(findUpdate(async () => Promise.reject(new Error('hors ligne')), '1.0.2'));
});

test('ne propose pas un installateur sans empreinte ou venu d’ailleurs', async () => {
  for (const asset of [
    { digest: null },
    { digest: 'md5:abc' },
    { browser_download_url: 'https://exemple.net/Monolith-Setup-2.0.0.exe' },
    { size: 9e9 },
    { name: 'Autre.exe' },
  ]) {
    const found = await findUpdate(answer(release(asset)), '1.0.2');
    assert.equal(found.version, '2.0.0');
    assert.equal(found.setup, null);
  }
});

test('télécharge, vérifie et range l’installateur', async () => {
  const dir = temp(),
    seen = [];
  const file = await downloadSetup(async () => new Response(CONTENT), update, dir, { onProgress: (p) => seen.push(p) });
  assert.deepEqual(fs.readdirSync(dir), ['Monolith-Setup-2.0.0.exe']);
  assert.ok(fs.readFileSync(file).equals(CONTENT));
  assert.equal(seen.at(-1), 1);
});

test('un téléchargement modifié, tronqué, trop long, refusé, coupé ou bloqué ne laisse aucun fichier', async () => {
  const altered = Buffer.from(CONTENT);
  altered[10] ^= 1;
  const endless = () =>
    new Response(
      new ReadableStream({ start: (c) => (c.enqueue(CONTENT.subarray(0, 100)), setTimeout(() => c.error(new Error('annulé')), 20)) }),
    );
  for (const fetch of [
    async () => new Response(altered),
    async () => new Response(CONTENT.subarray(0, 500)),
    async () => new Response(Buffer.concat([CONTENT, CONTENT])),
    async () => new Response('absent', { status: 404 }),
    async () => Promise.reject(new Error('hors ligne')),
    async () => endless(),
    async () => new Response(new ReadableStream({ start: (c) => c.enqueue(CONTENT.subarray(0, 100)) })),
    (_url, { signal }) => new Promise((_ok, no) => signal.addEventListener('abort', no)),
  ]) {
    const dir = temp();
    await assert.rejects(downloadSetup(fetch, update, dir, { patience: 60 }));
    assert.equal(fs.existsSync(dir), false);
  }
});
