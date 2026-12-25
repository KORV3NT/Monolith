'use strict';
// Diagnostic : lance la détection sans l'interface.  node scripts/scan-cli.js [--fast]
const { scan } = require('../src/main/scanner');

scan({ fullDisk: !process.argv.includes('--fast') }).then((r) => {
  const rows = r.games.sort((a, b) => a.source.localeCompare(b.source) || a.title.localeCompare(b.title));
  for (const g of rows)
    console.log(
      `${g.confidence === 'low' ? '?' : ' '} ${g.source.padEnd(9)} ${g.title.slice(0, 40).padEnd(41)} ${g.aumid || (g.exe || '').replace(g.root, '~')}${g.args ? `  [${g.args.slice(0, 60)}]` : ''}${g.source === 'disk' ? `   <${g.root}> ${g.why}` : ''}${g.art && !g.art.cover ? '  (sans jaquette)' : ''}`,
    );
  console.log(`\n${rows.length} jeux, ${r.dirs} dossiers, ${(r.ms / 1000).toFixed(1)} s`, r.errors);
});
