'use strict';
// Taille des jeux sur le disque, mesurée dans un thread séparé et à petit débit. Lecture seule.
const fsp = require('node:fs/promises');
const path = require('node:path');
const { parentPort, workerData, isMainThread } = require('node:worker_threads');

async function folderSize(root, lanes = 12) {
  const stack = [root];
  let total = 0,
    active = 0;
  await new Promise((done) => {
    const next = () => {
      while (active < lanes && stack.length) {
        active++;
        visit(stack.pop()).finally(() => {
          active--;
          next();
        });
      }
      if (!active && !stack.length) done();
    };
    async function visit(dir) {
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const files = [];
      for (const e of entries) {
        if (e.isDirectory()) stack.push(path.join(dir, e.name));
        else if (e.isFile()) files.push(path.join(dir, e.name));
      }
      for (const f of files) {
        // Lire d'abord, additionner ensuite : « total += await » perdrait les ajouts faits entre-temps par les autres dossiers.
        const size = await fsp.stat(f).then(
          (s) => s.size,
          () => 0,
        );
        total += size;
      }
    }
    next();
  });
  return total;
}

module.exports = { folderSize };

if (!isMainThread && workerData?.monolithSizes) {
  (async () => {
    for (const { id, root } of workerData.monolithSizes) parentPort.postMessage({ id, bytes: await folderSize(root) });
    parentPort.close();
  })();
}
