'use strict';
// Désinstallation : Monolith n'efface jamais rien, il ouvre celle que le launcher a prévue pour le jeu.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { command } = require('./battlenet');
const { norm } = require('./exe-picker');

// Désinstallateurs déclarés à Windows, les mêmes que dans « Applications ». Relus à chaque fois : une mise à jour peut les changer.
const SCRIPT = `
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false
$r='Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
ConvertTo-Json -Compress @("HKLM:\\$r","HKLM:\\$($r.Replace('Software\\','Software\\WOW6432Node\\'))","HKCU:\\$r" | ForEach-Object { Get-ItemProperty $_ } | Where-Object { $_.UninstallString } | ForEach-Object { @{ key=$_.PSChildName; name=[string]$_.DisplayName; path=[string]$_.InstallLocation; uninstall=[string]$_.UninstallString } })
`;
const powershell = (script, env) =>
  new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8', env: { ...process.env, ...env } },
      (err, out) => (err ? reject(err) : resolve(out)),
    );
  });
const registered = async () => [JSON.parse((await powershell(SCRIPT)).replace(/^\uFEFF/, '') || '[]')].flat();

// « "C:\Un dossier\unins.exe" /option » en { file, args } ; null si ce n'est pas un programme existant.
function parseCommand(line, exists = fs.existsSync) {
  const m = /^\s*"([^"]+)"\s*(.*)$/.exec(line || '') || /^\s*(.+?\.exe)(?:\s+(.*))?$/i.exec(line || '');
  if (!m) return null;
  const file = m[1],
    args = (m[2] || '').trim();
  // « /I » ouvrirait la réparation au lieu de la désinstallation.
  if (/^(.*\\)?msiexec(\.exe)?$/i.test(file)) return { file: 'msiexec.exe', args: args.replace(/^\/I/i, '/X') };
  return path.win32.isAbsolute(file) && /\.exe$/i.test(file) && exists(file) ? { file, args } : null;
}

const place = (p) =>
  String(p || '')
    .replace(/"/g, '')
    .replace(/\//g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase();

function findEntry(game, entries) {
  const { source, id } = game;
  if (source === 'battlenet' && game.bnet) return entries.find((e) => `${e.uninstall} `.includes(` --uid=${game.bnet.uid} `));
  if (source === 'riot') {
    const [, product, line] = /^riot-(.+)-([^-]+)$/.exec(id) || [];
    return entries.find((e) => `${e.uninstall} `.includes(` --uninstall-product=${product} --uninstall-patchline=${line} `));
  }
  const gog = source === 'gog' && entries.find((e) => e.key === `${id.slice(4)}_is1`);
  if (gog) return gog;
  const root = place(game.root);
  // À la racine d'un disque, on ne peut pas savoir à qui appartient le désinstallateur.
  if (root.length < 4) return null;
  const here = entries.filter((e) => place(e.path) === root);
  return here.length > 1 ? here.find((e) => norm(e.name) === norm(game.title)) : here[0];
}

// { uri } ou { file, args }, avec
//   sure : le launcher demande lui-même confirmation avant d'effacer (vérifié pour chacun) ;
//   kind : « page » ou « windows » quand il reste un choix à faire dans la fenêtre ouverte.
// null si le jeu n'a pas de désinstallateur.
function uninstallPlan(game, entries, exists) {
  if (game.source === 'steam') return { uri: `steam://uninstall/${game.appid}`, sure: true };
  if (game.source === 'epic' && game.uri) return { uri: game.uri.replace(/\?.*$/, '?action=uninstall'), sure: true };
  if (game.source === 'ubisoft') return { uri: `uplay://uninstall/${game.id.slice(8)}`, sure: false };
  if (game.source === 'xbox' && game.aumid)
    return { uri: `ms-settings:appsfeatures-app?${game.aumid.split('!')[0]}`, sure: true, kind: 'windows' };
  const entry = findEntry(game, entries),
    run = entry && parseCommand(entry.uninstall, exists);
  // « _is1 » : désinstallateur Inno Setup ; CitizenFX : FiveM et RedM.
  if (run) return { ...run, sure: ['battlenet', 'riot', 'rockstar'].includes(game.source) || /_is1$|^CitizenFX_/.test(entry.key) };
  const code = game.bnet && /^launch (\S+)/.exec(command(game.bnet.uid))?.[1];
  return code ? { uri: `battlenet://${code}`, sure: true, kind: 'page' } : null;
}

// Par l'intermédiaire de Windows, qui demande les droits administrateur si le désinstallateur les réclame.
const runUninstaller = ({ file, args }) =>
  powershell(
    '$p=@{FilePath=$env:MONO_EXE}; if($env:MONO_ARGS){$p.ArgumentList=$env:MONO_ARGS}; if(Test-Path -LiteralPath $env:MONO_CWD){$p.WorkingDirectory=$env:MONO_CWD}; Start-Process @p -ErrorAction Stop',
    { MONO_EXE: file, MONO_ARGS: args, MONO_CWD: path.dirname(file) },
  );

// Ce qui disparaît avec le jeu : son exécutable, ou son dossier si l'exécutable est celui du launcher.
const witness = (game) => (game.exe && place(game.exe).startsWith(`${place(game.root)}\\`) ? game.exe : game.root);
// Un disque débranché n'est pas une désinstallation.
const isGone = (file, exists = fs.existsSync) => exists(path.parse(file).root) && !exists(file);

module.exports = { registered, parseCommand, uninstallPlan, runUninstaller, witness, isGone };
