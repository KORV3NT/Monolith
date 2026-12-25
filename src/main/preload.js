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
  'setSteamKey',
  'removeSteamKey',
  'openSteamKeyPage',
  'window',
];
const api = Object.fromEntries(METHODS.map((m) => [m, (...a) => ipcRenderer.invoke(m, ...a)]));
api.on = (fn) => ipcRenderer.on('event', (_e, data) => fn(data));
api.zoom = (f) => webFrame.setZoomFactor(f);
api.pathOf = (file) => webUtils.getPathForFile(file);
contextBridge.exposeInMainWorld('monolith', api);
