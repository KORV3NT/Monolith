'use strict';
// Moteur de détection. Phase 1 : catalogues des lanceurs. Phase 2 : parcours complet des disques.
// Lecture seule : aucun fichier n'est modifié ni exécuté.
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { systemInfo } = require('./system-info');
const { pickExe, norm } = require('./exe-picker');
const battlenet = require('./battlenet');

const exists = (p) =>
  fsp.access(p).then(
    () => true,
    () => false,
  );
const readJson = async (p) => JSON.parse((await fsp.readFile(p, 'utf8')).replace(/^\uFEFF/, ''));
const readDir = (p) => fsp.readdir(p).catch(() => []);
const clean = (p) => path.normalize(String(p || '').replace(/^"|"$/g, '')).replace(/[\\/]+$/, '');
const idFor = (source, key) => `${source}-${crypto.createHash('sha1').update(String(key).toLowerCase()).digest('hex').slice(0, 12)}`;

// Applications Steam qui ne sont pas des jeux.
const STEAM_TOOLS = new Set(['228980', '250820', '431960', '1070560', '1391110', '1628350']);

function prettyTitle(raw, folder = false) {
  const t = String(raw)
    .replace(/[™®©]/g, '')
    .replace(/\s*[([{](v?\d[\w.\- ]*|build[^)\]}]*|repack[^)\]}]*|x64|x86)[)\]}].*$/i, '')
    .replace(/[-_ ]+(win64|win32|windows|x64|x86|pc|setup|portable)$/i, '')
    .replace(/[-_ ]v\d+(\.\d+)*.*$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+ALL DLCS?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Un nom de dossier collé (« MonSuperJeu ») est redécoupé ; un titre officiel, jamais.
  return (folder && !t.includes(' ') ? t.replace(/([a-z])([A-Z])/g, '$1 $2') : t) || String(raw);
}

async function build(base) {
  const root = clean(base.root);
  const titles = [base.title, path.basename(root)];
  const picked = await pickExe(root, titles, base.exeHint);
  const { exeHint, ...rest } = base;
  return {
    args: '',
    kind: 'game',
    confidence: 'high',
    uri: null,
    ...rest,
    root,
    ...picked,
    ...(base.fixedExe ? { exe: base.fixedExe } : {}),
    ...(picked.official ? { note: 'This game’s anti-cheat requires its official launcher. Click Play there to start.' } : {}),
  };
}

// ---------- Phase 1 : lanceurs ----------

async function steamArt(steam, appid) {
  const dir = path.join(steam, 'appcache', 'librarycache', String(appid));
  const files = [];
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory()) for (const f of await readDir(path.join(dir, e.name))) files.push(path.join(dir, e.name, f));
    else files.push(path.join(dir, e.name));
  }
  const find = (re) => files.find((f) => re.test(path.basename(f))) || null;
  return {
    cover: find(/^library_(600x900|capsule)[^.]*\.(jpg|png)$/i),
    hero: find(/^library_hero\.(jpg|png)$/i),
    header: find(/^(library_)?header[^.]*\.(jpg|png)$/i),
    logo: find(/^logo[^.]*\.png$/i),
  };
}

async function fromSteam(info) {
  if (!info.steam) return [];
  const steam = clean(info.steam);
  const names = new Map(info.uninstall.map((u) => [u.key, u.name]));
  const libs = new Map([[steam.toLowerCase(), steam]]);
  try {
    const vdf = await fsp.readFile(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
      const p = clean(m[1].replace(/\\\\/g, '\\'));
      libs.set(p.toLowerCase(), p);
    }
  } catch {
    /* une seule bibliothèque */
  }
  const out = [];
  for (const lib of libs.values()) {
    const apps = path.join(lib, 'steamapps');
    for (const f of (await readDir(apps)).filter((x) => /^appmanifest_\d+\.acf$/i.test(x))) {
      const txt = await fsp.readFile(path.join(apps, f), 'utf8').catch(() => '');
      const get = (k) => txt.match(new RegExp(`"${k}"\\s+"([^"]*)"`, 'i'))?.[1];
      const appid = get('appid');
      const root = path.join(apps, 'common', get('installdir') || '');
      if (!appid || appid === '228980' || !get('installdir') || !(await exists(root))) continue;
      let title = get('name') || '';
      if (!title || /^appid_\d+$/.test(title)) title = names.get(`Steam App ${appid}`) || get('installdir');
      out.push({
        id: `steam-${appid}`,
        source: 'steam',
        appid,
        title: prettyTitle(title).replace(/:\s*$/, ''),
        root,
        uri: `steam://rungameid/${appid}`,
        kind: STEAM_TOOLS.has(appid) ? 'tool' : 'game',
        art: await steamArt(steam, appid),
        bytes: Number(get('SizeOnDisk')) || null,
      });
    }
  }
  return out;
}

// Epic a deux générations de launcher. L'ancienne écrit dans ProgramData ; la nouvelle (fin 2026), dans LocalAppData.
const EPIC_V1 = path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data');
const EPIC_V2 = path.join(process.env.LOCALAPPDATA || '', 'com.epicgames.eglv2');

// Titres et images connus d'Epic, par identifiant de catalogue ou de jeu.
async function epicCatalog() {
  const byItem = new Map(),
    titles = new Map();
  try {
    const raw = await fsp.readFile(path.join(EPIC_V1, 'Catalog', 'catcache.bin'), 'utf8');
    for (const x of JSON.parse(Buffer.from(raw, 'base64').toString('utf8'))) byItem.set(x.id, x);
  } catch {
    /* nouveau launcher */
  }
  try {
    for (const [id, x] of Object.entries((await readJson(path.join(EPIC_V2, 'cache', 'prod', 'catalog-cache.json'))).items || {}))
      if (x?.item) byItem.set(id, x.item);
  } catch {
    /* ancien launcher */
  }
  const accounts = path.join(EPIC_V2, 'cache', 'prod', 'account');
  for (const a of await readDir(accounts)) {
    try {
      for (const x of (await readJson(path.join(accounts, a, 'library-cache.json'))).items || [])
        if (x?.appId?.appName && x.title) titles.set(x.appId.appName, x.title);
    } catch {
      /* absent */
    }
  }
  return { byItem, titles };
}

function epicGame(catalog, { app, item, namespace, root, exe, args, title }) {
  const info = catalog.byItem.get(item),
    imgs = info?.keyImages || [];
  const url = (...types) => types.map((t) => imgs.find((x) => x.type === t)?.url).find(Boolean) || null;
  const name = title || info?.title || catalog.titles.get(app);
  return {
    id: `epic-${app}`,
    source: 'epic',
    title: name ? prettyTitle(name) : prettyTitle(path.basename(clean(root)), true),
    root,
    exeHint: exe ? path.join(root, exe) : null,
    args: args || '',
    uri: `com.epicgames.launcher://apps/${encodeURIComponent(`${namespace}:${item}:${app}`)}?action=launch&silent=true`,
    artUrls: { cover: url('DieselGameBoxTall', 'OfferImageTall'), hero: url('DieselGameBox', 'OfferImageWide') },
  };
}

// Carte d'identité laissée par Epic dans le dossier de chaque jeu : reste valable quel que soit le launcher.
async function epicStamp(root) {
  const dir = path.join(root, '.egstore');
  for (const f of (await readDir(dir)).filter((x) => /\.mancpn$/i.test(x))) {
    const m = await readJson(path.join(dir, f)).catch(() => null);
    if (m?.AppName) return { app: m.AppName, item: m.CatalogItemId, namespace: m.CatalogNamespace, root };
  }
  return null;
}

async function fromEpic(catalog) {
  const found = new Map();
  const manifests = path.join(EPIC_V1, 'Manifests');
  for (const f of (await readDir(manifests)).filter((x) => /\.item$/i.test(x))) {
    const m = await readJson(path.join(manifests, f)).catch(() => null);
    if (!m?.LaunchExecutable || !m.InstallLocation || /engines|plugins|editors/i.test((m.AppCategories || []).join(','))) continue;
    found.set(m.AppName, {
      app: m.AppName,
      item: m.CatalogItemId,
      namespace: m.CatalogNamespace,
      root: m.InstallLocation,
      exe: m.LaunchExecutable,
      args: m.LaunchCommand,
      title: m.DisplayName,
    });
  }
  const lines = (await fsp.readFile(path.join(EPIC_V2, 'installations.jsonl'), 'utf8').catch(() => '')).split('\n');
  for (const line of lines) {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      continue;
    }
    // « ue » : Unreal Engine et ses outils, pas des jeux.
    if (!m?.artifactId || !m.dir || !m.launchExecutable || m.namespace === 'ue' || m.complete === false) continue;
    found.set(m.artifactId, {
      app: m.artifactId,
      item: m.itemId,
      namespace: m.namespace,
      root: m.dir,
      exe: m.launchExecutable,
      args: m.launchCommand,
    });
  }
  const out = [];
  for (const g of found.values()) if (!/^UE_/.test(g.app) && (await exists(g.root))) out.push(epicGame(catalog, g));
  return out;
}

function fromGog(info) {
  return info.gog
    .filter((g) => g.exe && g.path && !g.dependsOn)
    .map((g) => ({
      id: `gog-${g.id}`,
      source: 'gog',
      title: prettyTitle(g.name),
      root: g.path,
      // Les « prelaunchers » sont contournables : on préfère alors l'exécutable du jeu.
      exeHint: /launcher/i.test(path.basename(g.exe)) ? null : g.exe,
    }));
}

function fromUbisoft(info) {
  return info.ubisoft
    .filter((u) => u.path)
    .map((u) => {
      const reg = info.uninstall.find((x) => x.key === `Uplay Install ${u.id}`);
      return {
        id: `ubisoft-${u.id}`,
        source: 'ubisoft',
        title: reg?.name ? prettyTitle(reg.name) : prettyTitle(path.basename(clean(u.path)), true),
        root: u.path,
        uri: `uplay://launch/${u.id}/0`,
      };
    });
}

async function fromRiot(info) {
  const j = await readJson(path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Riot Games', 'RiotClientInstalls.json')).catch(
    () => null,
  );
  const client = j && clean(j.rc_default || j.rc_live || '');
  if (!client || !(await exists(client))) return [];
  const out = [];
  for (const u of info.uninstall) {
    const m = u.uninstall?.match(/--uninstall-product=(\S+)\s+--uninstall-patchline=(\S+)/);
    if (!m || !u.path) continue;
    out.push({
      id: `riot-${m[1]}-${m[2]}`,
      source: 'riot',
      title: prettyTitle(u.name),
      root: u.path,
      fixedExe: client,
      args: `--launch-product=${m[1]} --launch-patchline=${m[2]}`,
      note: 'Riot requires its own client: it opens straight on the game.',
    });
  }
  return out;
}

async function fromXbox(info) {
  const out = [];
  for (const x of info.xbox) {
    // Le dossier XboxGames est lisible, contrairement à WindowsApps.
    let root = x.path;
    for (const d of info.drives) {
      for (const n of await readDir(`${d.id}\\XboxGames`)) {
        const c = `${d.id}\\XboxGames\\${n}\\Content`;
        const cfg = await fsp.readFile(path.join(c, 'MicrosoftGame.config'), 'utf8').catch(() => '');
        if (cfg.includes(`"${x.pkg}"`)) root = c;
      }
    }
    out.push({ id: idFor('xbox', x.aumid), source: 'xbox', title: prettyTitle(x.name), root, aumid: x.aumid });
  }
  return out;
}

function fromBattlenet(info) {
  const client = info.uninstall.find((u) => u.name === 'Battle.net' && u.path);
  return battlenet.installed().map(({ uid, dir }) => {
    const reg = info.uninstall.find((u) => u.uninstall?.includes(`--uid=${uid} `));
    return {
      id: idFor('battlenet', clean(dir)),
      source: 'battlenet',
      title: prettyTitle(reg?.name || path.basename(clean(dir))),
      root: dir,
      bnet: { uid, client: client ? path.join(clean(client.path), 'Battle.net.exe') : null },
    };
  });
}

const PUBLISHERS = [
  [/^blizzard/i, 'battlenet'],
  [/^electronic arts/i, 'ea'],
  [/^rockstar games/i, 'rockstar'],
  [/^battlestate/i, 'autre'],
  [/^cfx\.re/i, 'autre'],
  [/^mojang/i, 'autre'],
];
async function fromRegistry(info) {
  const out = [];
  for (const u of info.uninstall) {
    const source = PUBLISHERS.find(([re]) => re.test(u.publisher || ''))?.[1];
    if (!source || !u.path || /launcher|sdk|battle\.net|^ea app|origin|social club/i.test(u.name) || !(await exists(clean(u.path))))
      continue;
    const g = { id: idFor(source, clean(u.path)), source, title: prettyTitle(u.name), root: u.path };
    if (/tarkov/i.test(u.name)) {
      const l = info.uninstall.find((x) => /^battlestate games launcher/i.test(x.name));
      const exe = l?.path && path.join(clean(l.path), 'BsgLauncher.exe');
      if (exe && (await exists(exe))) {
        g.fixedExe = exe;
        g.note = 'Tarkov’s anti-cheat requires its official launcher.';
      }
    }
    out.push(g);
  }
  return out;
}

// ---------- Phase 2 : disques ----------

const SKIP = new Set([
  'windows',
  'windows.old',
  '$recycle.bin',
  'system volume information',
  'node_modules',
  '.git',
  'perflogs',
  'recovery',
  '$windows.~bt',
  '$windows.~ws',
  'windowsapps',
  'wpsystem',
  'wudownloadcache',
  'msys64',
  'mingw64',
  'inetpub',
  'winsxs',
  '.nuget',
  '.gradle',
  '.cargo',
  '.rustup',
  '.vscode',
  '.android',
  '__pycache__',
  'site-packages',
  'temp',
  'cache',
  'caches',
  'code cache',
  'gpucache',
  'package cache',
  'packages',
  'nvidia corporation',
  'nvidia',
  'intel',
  'microsoft',
  'microsoft visual studio',
  'windows kits',
  'dotnet',
  'jetbrains',
  'docker',
  'overwolf',
  'installer',
  'common files',
  'reference assemblies',
  'library',
  'deriveddatacache',
  'intermediate',
  'crashdumps',
]);
// Outils de développement, qui contiennent les mêmes bibliothèques que les jeux.
const DEV =
  /[\\/](unity[\\/ ]?(hub|\d|editor)|ue_\d|unreal ?engine[\\/]|epic games[\\/](launcher|ue)|steam[\\/]?$|oculus[\\/]support|virtual desktop|blender|obs-studio|medal[\\/]|ubisoft game launcher|ea desktop|paradox interactive[\\/]launcher|bsglauncher|redlauncher|dzsalauncher|python\d*|java|android)/i;

function signals(files, dirs) {
  const f = new Set(files),
    d = new Set(dirs);
  const exes = files.filter((x) => x.endsWith('.exe')).map((x) => x.slice(0, -4));
  let s = 0;
  const why = [];
  const add = (n, w) => {
    s += n;
    why.push(w);
  };
  if (exes.some((e) => d.has(`${e}_data`))) add(6, 'Unity');
  if (exes.some((e) => e.endsWith('-win64-shipping') || e.endsWith('-wingdk-shipping'))) add(6, 'Unreal');
  if (exes.length && d.has('engine') && dirs.length > 1) add(6, 'Unreal'); // racine d'un jeu Unreal : Jeu.exe + Engine + Projet
  if (f.has('steam_api.dll') || f.has('steam_api64.dll')) add(4, 'Steamworks');
  if (f.has('galaxy.dll') || f.has('galaxy64.dll')) add(3, 'GOG');
  if (files.some((x) => /^goggame-\d+\.info$/.test(x))) add(6, 'GOG');
  if (files.some((x) => /^(uplay|upc)_r\d.*\.dll$/.test(x))) add(4, 'Ubisoft');
  if (exes.length && f.has('.build.info')) add(6, 'Blizzard');
  if (f.has('microsoftgame.config')) add(6, 'Xbox');
  if (f.has('eossdk-win64-shipping.dll')) add(3, 'Epic');
  if (f.has('bink2w64.dll') || f.has('binkw32.dll') || f.has('binkw64.dll')) add(4, 'Bink');
  if (exes.length && f.has('data.win')) add(6, 'GameMaker');
  if (exes.some((e) => f.has(`${e}.pck`))) add(6, 'Godot');
  if (exes.length && d.has('renpy') && d.has('game')) add(6, 'Ren’Py');
  if (exes.length && files.some((x) => /^rgss\d+.*\.dll$/.test(x))) add(6, 'RPG Maker');
  if (f.has('nw.dll') && (d.has('www') || f.has('package.json'))) add(3, 'NW.js');
  if (f.has('gameinfo.txt') || f.has('hl2.exe')) add(5, 'Source');
  if (f.has('love.dll')) add(5, 'LÖVE');
  if (exes.length && (d.has('battleye') || d.has('easyanticheat'))) add(5, 'Anti-triche');
  if (files.some((x) => /^fmod(ex|studio|)?(l|64)?.*\.dll$/.test(x))) add(2, 'FMOD');
  if (files.some((x) => /^(xinput1_\d|x3daudio1_\d|d3dx9_\d+|xaudio2_\d)\.dll$/.test(x))) add(1, 'DirectX');
  if (f.has('openal32.dll') || f.has('sdl2.dll') || f.has('physxcommon_64.dll')) add(1, 'Media');
  return { score: s, why, hasExe: exes.length > 0 };
}

const INNER =
  /^(bin|bin64|bin32|binaries|win64|win32|wingdk|x64|x86|x86_64|system|release|retail|plugins|build|exe|game|thirdparty|steam.*|win_?x64|windows(noeditor)?|shipping)$/i;
function gameRoot(dir) {
  const ue = dir.match(/^(.*)[\\/][^\\/]+[\\/]Binaries[\\/]Win(64|GDK|32)$/i);
  if (ue && path.dirname(ue[1]) !== ue[1]) return ue[1];
  let cur = dir;
  while (INNER.test(path.basename(cur)) || /_data$/i.test(path.basename(cur))) {
    const up = path.dirname(cur);
    if (path.dirname(up) === up) break; // ne jamais prendre la racine d'un disque
    cur = up;
  }
  return cur;
}

async function walk(starts, known, opts, onFind, onProgress) {
  const roots = new Set(known.map((k) => k.toLowerCase()));
  const excluded = (opts.excluded || []).map((p) => clean(p).toLowerCase());
  const inside = (p) => {
    let c = p.toLowerCase();
    for (;;) {
      if (roots.has(c)) return true;
      const u = path.dirname(c);
      if (u === c) return false;
      c = u;
    }
  };
  const barred = (p) => {
    const l = p.toLowerCase();
    return excluded.some((e) => l === e || l.startsWith(`${e}\\`));
  };
  const stack = starts.slice();
  let active = 0,
    count = 0;
  const finds = [];
  await new Promise((done) => {
    const next = () => {
      if (opts.isCancelled?.()) stack.length = 0;
      while (active < 48 && stack.length) {
        active++;
        visit(stack.pop()).finally(() => {
          active--;
          next();
        });
      }
      if (!active && !stack.length) done();
    };
    async function visit(dir) {
      if (inside(dir) || barred(dir)) return;
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      if (++count % 400 === 0) onProgress(count, dir);
      const files = [],
        dirs = [];
      for (const e of entries) (e.isDirectory() ? dirs : e.isFile() ? files : []).push(e.name);
      if (files.length && !DEV.test(`${dir}\\`)) {
        const sig = signals(
          files.map((x) => x.toLowerCase()),
          dirs.map((x) => x.toLowerCase()),
        );
        if (sig.score >= 3) {
          const root = gameRoot(dir);
          if (!inside(root) && !barred(root)) {
            roots.add(root.toLowerCase());
            finds.push(onFind(root, sig));
            return;
          }
        }
      }
      for (const d of dirs) if (!SKIP.has(d.toLowerCase())) stack.push(path.join(dir, d));
    }
    next();
  });
  await Promise.all(finds);
  return count;
}

// ---------- Orchestration ----------

// Windows note (en ROT13) la date du dernier lancement des programmes ouverts depuis l'Explorateur.
function windowsRuns(runs) {
  const rot = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((((c.charCodeAt(0) & 31) + 12) % 26) + (c.charCodeAt(0) & 96) + 1));
  return runs.map((r) => ({ path: rot(r.path).toLowerCase(), last: r.last })).filter((r) => /^[a-z]:.*\.exe$/.test(r.path));
}

async function scan(opts = {}, emit = () => {}) {
  const t0 = Date.now();
  emit({ type: 'status', text: 'Reading installed launchers…' });
  const info = await (opts.info ?? systemInfo());
  for (const k of ['drives', 'gog', 'ubisoft', 'uninstall', 'xbox', 'runs'])
    info[k] = Array.isArray(info[k]) ? info[k] : info[k] ? [info[k]] : [];
  const errors = [];
  const safe = async (name, fn) => {
    try {
      return await fn();
    } catch (e) {
      errors.push(`${name} : ${e.message}`);
      return [];
    }
  };

  const epic = await epicCatalog();
  const lists = [
    await safe('Riot', () => fromRiot(info)),
    await safe('Steam', () => fromSteam(info)),
    await safe('Epic', () => fromEpic(epic)),
    await safe('GOG', () => fromGog(info)),
    await safe('Ubisoft', () => fromUbisoft(info)),
    await safe('Xbox', () => fromXbox(info)),
    await safe('Battle.net', () => fromBattlenet(info)),
    await safe('Registry', () => fromRegistry(info)),
  ];
  const games = [];
  const rootsSeen = new Set(),
    ids = new Set();
  const riotTitles = new Set(lists[0].map((g) => norm(g.title)));
  const allRoots = [];
  for (const g of lists.flat()) {
    const root = clean(g.root);
    allRoots.push(root);
    if (ids.has(g.id) || rootsSeen.has(root.toLowerCase())) continue;
    if (g.source === 'epic' && riotTitles.has(norm(g.title))) continue; // simple installateur Riot
    if (!(await exists(root))) continue;
    ids.add(g.id);
    rootsSeen.add(root.toLowerCase());
    const built = await build(g);
    if (!built.exe && !built.aumid) continue;
    games.push(built);
    emit({ type: 'game', game: built });
  }

  let dirs = 0;
  if (opts.fullDisk !== false) {
    const drives = opts.paths?.length
      ? opts.paths.map(clean)
      : info.drives.filter((d) => !d.removable || opts.removable).map((d) => `${d.id}\\`);
    if (info.steam) allRoots.push(clean(info.steam));
    dirs = await walk(
      drives,
      allRoots,
      opts,
      async (root, sig) => {
        const title = prettyTitle(path.basename(root), true);
        const stamp = await epicStamp(root);
        if (stamp && ids.has(`epic-${stamp.app}`)) return;
        const g = await build(
          stamp
            ? { ...epicGame(epic, stamp), why: sig.why }
            : { id: idFor('disk', root), source: 'disk', title, root, confidence: sig.score >= 5 ? 'high' : 'low', why: sig.why },
        );
        if (!g.exe) return;
        // Le parcours est parallèle : un indice faible peut être lu avant un indice fort du même jeu.
        if (g.candidates.some((p) => /-shipping\.exe$/i.test(p))) g.confidence = 'high';
        // Projets en cours de développement et applications : à confirmer par l'utilisateur.
        if (/[\\/](dev|projects?|projets?|repos|source|unity games|appdata|program files)( \(x86\))?[\\/]/i.test(`${root}\\`))
          g.confidence = 'low';
        games.push(g);
        emit({ type: 'game', game: g });
      },
      (n, dir) => emit({ type: 'progress', count: n, dir }),
    );
  }
  for (const g of games) if (g.kind === 'tool') g.confidence = 'low';
  return {
    games,
    errors,
    steam: info.steam ? clean(info.steam) : null,
    runs: windowsRuns(info.runs),
    drives: info.drives,
    dirs,
    ms: Date.now() - t0,
    cancelled: !!opts.isCancelled?.(),
  };
}

module.exports = { epicCatalog, epicGame, steamArt, scan, windowsRuns, prettyTitle, signals, gameRoot, clean, idFor };

// Exécution dans un thread séparé, pour garder l'interface fluide.
const { parentPort, workerData, isMainThread } = require('node:worker_threads');
if (!isMainThread && workerData?.monolithScan) {
  let cancelled = false;
  // Les réponses de Windows viennent du processus principal, seul à lancer des programmes (voir system-info.js).
  const info = new Promise((resolve, reject) => {
    parentPort.on('message', (m) => {
      if (m === 'cancel') cancelled = true;
      else if (m.info) resolve(m.info);
      else reject(new Error(m.failed));
    });
  });
  scan({ ...workerData.options, info, isCancelled: () => cancelled }, (e) => parentPort.postMessage(e))
    .then(
      (r) => parentPort.postMessage({ type: 'done', result: r }),
      (e) => parentPort.postMessage({ type: 'error', message: e.message }),
    )
    .finally(() => parentPort.close());
}
