'use strict';
// Produit dist/Monolith-win32-x64/Monolith.exe
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');

// Un antivirus peut retenir un instant les fichiers tout juste écrits.
async function move(from, to) {
  for (let i = 0; ; i++) {
    try {
      return await fs.rename(from, to);
    } catch (e) {
      if (e.code === 'ENOENT' || i === 10) throw e;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

async function main() {
  const { packager } = await import('@electron/packager');
  const root = path.join(__dirname, '..');
  const temporary = path.join(root, 'dist', '.build');
  const [built] = await packager({
    dir: root,
    out: temporary,
    name: 'Monolith',
    platform: 'win32',
    arch: 'x64',
    overwrite: true,
    asar: true,
    prune: true,
    icon: path.join(root, 'src', 'ui', 'icon.ico'),
    // Aucune dépendance n'est nécessaire à l'exécution : seul « src » est livré.
    ignore: [
      /^\/(dist|test|scripts|docs|build|node_modules|\.git)($|\/)/,
      /^\/(README\.md|package-lock\.json|\.git(attributes|ignore)|electron-builder\.yml)$/,
    ],
    win32metadata: { FileDescription: 'Monolith', ProductName: 'Monolith', CompanyName: 'Monolith' },
  });
  // L'ancienne version reste en place jusqu'au bout : si l'exe manquait, Windows retiendrait une icône vide pour ses raccourcis.
  const out = path.join(root, 'dist', path.basename(built)),
    old = path.join(temporary, 'old');
  await move(out, old).catch((e) => {
    if (e.code !== 'ENOENT') throw new Error(`Ferme Monolith avant de compiler (${e.code}).`);
  });
  await move(built, out);
  await fs.rm(temporary, { recursive: true, force: true });
  if (process.platform === 'win32') execFile('ie4uinit.exe', ['-show'], () => {}); // relit les icônes
  console.log(out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
