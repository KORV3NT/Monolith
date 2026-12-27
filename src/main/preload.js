'use strict';
const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');

const METHODS = [
  'state',
  'scan',
  'cancelScan',
  'launch',
  'stopTracking',
  'saveSettings',
  'edit',
  'saveFolder',
  'deleteFolder',
  'addGames',
  'addPaths',
  'removeManual',
  'pickExe',
  'pickImage',
  'pickFolder',
  'openFolder',
  'exportData',
  'importData',
  'fetchArt',
  'artFor',
  'install',
  'openShop',
  'uninstall',
  'checkUpdate',
  'startUpdate',
  'openDownloadPage',
  'music',
  'musicDo',
  'setSteamKey',
  'removeSteamKey',
  'openSteamKeyPage',
  'setLanguage',
  'window',
];
const api = Object.fromEntries(METHODS.map((m) => [m, (...a) => ipcRenderer.invoke(m, ...a)]));
api.on = (fn) => ipcRenderer.on('event', (_e, data) => fn(data));
api.zoom = (f) => webFrame.setZoomFactor(f);
api.pathOf = (file) => webUtils.getPathForFile(file);
// Lu d'un bloc avant l'affichage : la page naît directement dans la bonne langue.
api.strings = ipcRenderer.sendSync('strings');
contextBridge.exposeInMainWorld('monolith', api);
