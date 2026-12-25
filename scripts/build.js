'use strict';
// Produit dist/Monolith-win32-x64/Monolith.exe
const path = require('node:path');

async function main() {
  const { packager } = await import('@electron/packager');
  const root = path.join(__dirname, '..');
  const [out] = await packager({
    dir: root,
    out: path.join(root, 'dist'),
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
  console.log(out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
