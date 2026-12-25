'use strict';
// Choisit, parmi tous les .exe d'un dossier, celui qui lance vraiment le jeu.
const fsp = require('node:fs/promises');
const path = require('node:path');

// Programmes annexes : jamais le jeu lui-même.
const HELPER =
  /unins|setup|install|redist|dxweb|crash|report|handler|helper|dotnet|directx|cefsharp|cefprocess|subprocess|browser|updater?|patcher|config|settings|server|editor|benchmark|touchup|cleanup|activation|easyanticheat|eac_|beservice|battleye|^7z|^7za|ffmpeg|diag|createdump|quicksfv|language|overlay|voice|proxy|^gdf|uplaylaunch|regist|dumper|bugsplat|notification|compiler|shadercache|dowser|prereq|vulkan(rt|info)|oalinst|physx|^python|^node$|^java|steamcmd|modkit|workshop|encoder|^launchpad|verif|epiconline|galaxy|^adb$|aapt|^ace-|^sguard/i;
const SKIP_DIR =
  /^(_?commonredist|_?redist.*|redistributables?|__installer|directx|dotnet.*|support|mono|monobleedingedge|easyanticheat|battleye|crashreporter|crashreportclient|content|localization|locales?|movies|videos|sounds?|audio|textures|streamingassets|paks|shadercache|\.git|node_modules|\$pluginsdir)$/i;

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f™®©]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

function words(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f™®©]/g, '')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// « Crusader Kings III » -> ck3, ckiii ; « Red Dead Redemption 2 » -> rdr2
function acronyms(title) {
  const w = words(title);
  if (w.length < 2) return [];
  const plain = w.map((x) => (/^\d+$/.test(x) || ROMAN[x] ? x : x[0])).join('');
  const digits = w.map((x) => (/^\d+$/.test(x) ? x : ROMAN[x] && x.length > 1 ? ROMAN[x] : x[0])).join('');
  return [...new Set([plain, digits])].filter((x) => x.length >= 2);
}

// ACE, l’anti-triche de Tencent, refuse un jeu qui n’a pas été ouvert par son propre launcher.
function officialLauncher(all, titles) {
  if (!all.ace && !all.some((e) => /^(ace-|sguard)/i.test(e.base))) return null;
  const own = all.filter((e) => /launcher$/i.test(e.base) && !HELPER.test(e.base)).sort((a, b) => a.depth - b.depth);
  const wanted = titles.map(norm).filter(Boolean);
  return own.find((e) => wanted.some((n) => norm(e.base).startsWith(n))) || own[0] || null;
}

async function listExes(root, maxDepth = 6, maxDirs = 2500) {
  const out = [];
  let queue = [[root, 0]];
  let seen = 0;
  while (queue.length && seen < maxDirs) {
    const batch = queue.splice(0, 24);
    seen += batch.length;
    await Promise.all(
      batch.map(async ([dir, depth]) => {
        let entries;
        try {
          entries = await fsp.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        const dirs = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name.toLowerCase()));
        if (dirs.has('anticheatexpert')) out.ace = true;
        for (const e of entries) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            if (depth < maxDepth && !SKIP_DIR.test(e.name)) queue.push([full, depth + 1]);
          } else if (/\.exe$/i.test(e.name)) {
            let size = 0;
            try {
              size = (await fsp.stat(full)).size;
            } catch {
              /* protégé */
            }
            const base = e.name.slice(0, -4);
            out.push({ path: full, base, depth, size, unity: dirs.has(`${base.toLowerCase()}_data`) });
          }
        }
      }),
    );
  }
  return out;
}

function scoreExe(exe, titles) {
  const n = norm(exe.base);
  const isTitle = titles.some((t) => norm(t) === n);
  if (!isTitle && HELPER.test(exe.base)) return -Infinity;
  let s = Math.min(8, Math.log2(exe.size / 1048576 + 1)) - exe.depth * 1.5;
  let match = 0;
  for (const t of titles) {
    const nt = norm(t);
    if (!nt) continue;
    if (n === nt) match = Math.max(match, 10);
    else if (n.length >= 3 && (nt.startsWith(n) || n.startsWith(nt))) match = Math.max(match, 7);
    else if (n.length >= 4 && (nt.includes(n) || n.includes(nt))) match = Math.max(match, 5);
    for (const a of acronyms(t))
      if (n === a) match = Math.max(match, 8);
      else if (n.startsWith(a) && a.length >= 3) match = Math.max(match, 5);
  }
  s += match;
  if (exe.unity) s += 8;
  if (/-shipping$/i.test(exe.base)) s += 4;
  if (/^start_protected_game$/i.test(exe.base)) s += 25; // Easy Anti-Cheat : point d'entrée obligatoire
  if (/_be$/i.test(exe.base)) s += 5; // BattlEye : idem
  if (/launch/i.test(exe.base)) s -= 5;
  if (/(x86|win32|_?32(bit)?)$/i.test(exe.base) || /[\\/](win32|x86)[\\/]/i.test(exe.path)) s -= 3;
  if (/dedicated|test|debug|demo_?tool|sdk/i.test(exe.base) && !isTitle) s -= 6;
  return s;
}

async function pickExe(root, titles, hint) {
  const all = await listExes(root);
  const ranked = all
    .map((e) => ({ ...e, score: scoreExe(e, titles) }))
    .filter((e) => e.score > -Infinity)
    .sort((a, b) => b.score - a.score);
  let exe = ranked[0]?.path || null;
  if (hint) {
    const h = path.normalize(hint).toLowerCase();
    const found = all.find((e) => e.path.toLowerCase() === h);
    if (found) exe = found.path;
  }
  const official = officialLauncher(all, titles);
  if (official) exe = official.path;
  return {
    exe,
    official: !!official,
    candidates: ranked.slice(0, 25).map((e) => e.path),
    procNames: [
      ...new Set([...ranked.map((e) => e.base.toLowerCase()), ...(exe ? [path.basename(exe, path.extname(exe)).toLowerCase()] : [])]),
    ].slice(0, 60),
  };
}

module.exports = { pickExe, listExes, scoreExe, norm, words, acronyms, HELPER };
