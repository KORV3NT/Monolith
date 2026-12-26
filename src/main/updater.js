'use strict';
// Mises à jour : repère la dernière version publiée sur GitHub, télécharge son installateur et le vérifie.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { t } = require('./i18n');

const REPO = 'KORV3NT/Monolith';
const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const DOWNLOADS = `https://github.com/${REPO}/releases/download/`;
const PAGE = `https://github.com/${REPO}/releases/latest`;
const MAX_SIZE = 500e6;

const parts = (version) =>
  /^v?(\d+)\.(\d+)\.(\d+)$/
    .exec(version || '')
    ?.slice(1)
    .map(Number);
function isNewer(version, current) {
  const a = parts(version),
    b = parts(current);
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

// Les nouveautés, une par ligne du journal, sans mise en forme.
const readNotes = (body) =>
  String(body || '')
    .replace(/\r?\n +/g, ' ')
    .split(/\r?\n/)
    .filter((l) => /^[-*] /.test(l))
    .map((l) =>
      l
        .slice(2)
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\*\*|`/g, '')
        .trim(),
    );

// { version, notes, setup } de la dernière version publiée, ou null si elle n'est pas plus récente
async function findUpdate(fetch, current) {
  const r = await fetch(LATEST, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) }).catch(
    () => null,
  );
  const release = r?.ok ? await r.json().catch(() => null) : null;
  if (!parts(release?.tag_name)) throw new Error(t('GitHub is not responding. Try again later.'));
  if (!isNewer(release.tag_name, current)) return null;
  const file = (release.assets || []).find((a) => /^Monolith-Setup-[\d.]+\.exe$/.test(a.name));
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(file?.digest || '')?.[1];
  // Sans empreinte ou venu d'ailleurs, l'installateur n'est pas proposé : il reste la page de téléchargement.
  const safe = sha256 && file.browser_download_url?.startsWith(DOWNLOADS) && file.size > 0 && file.size < MAX_SIZE;
  return {
    version: release.tag_name.replace(/^v/, ''),
    notes: readNotes(release.body),
    setup: safe ? { url: file.browser_download_url, size: file.size, sha256 } : null,
  };
}

// Enregistre l'installateur dans « dir » et renvoie son chemin. Un fichier incomplet ou modifié n'y reste jamais.
async function downloadSetup(fetch, { version, setup }, dir, { onProgress = () => {}, signal } = {}) {
  const partial = path.join(dir, 'download.part'),
    file = path.join(dir, `Monolith-Setup-${version}.exe`);
  const hash = crypto.createHash('sha256');
  let received = 0;
  try {
    await fsp.rm(dir, { recursive: true, force: true });
    await fsp.mkdir(dir, { recursive: true });
    const r = await fetch(setup.url, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await pipeline(async function* () {
      for await (const chunk of r.body) {
        received += chunk.length;
        if (received > setup.size) return;
        hash.update(chunk);
        onProgress(received / setup.size);
        yield chunk;
      }
    }, fs.createWriteStream(partial));
    if (received < setup.size) throw new Error('incomplet');
  } catch {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw new Error(t('The download was interrupted. Check your internet connection and try again.'));
  }
  if (received === setup.size && hash.digest('hex') === setup.sha256) {
    await fsp.rename(partial, file);
    return file;
  }
  await fsp.rm(dir, { recursive: true, force: true });
  throw new Error(t('The downloaded file does not match the published version, so it was deleted.'));
}

module.exports = { findUpdate, downloadSetup, isNewer, readNotes, PAGE };
