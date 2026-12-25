'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const METHODS = ['state', 'scan', 'cancelScan', 'launch', 'stopTracking', 'saveSettings', 'edit', 'saveFolder', 'deleteFolder', 'addGames', 'addPaths',
  'removeManual', 'pickExe', 'pickImage', 'pickFolder', 'openFolder', 'exportData', 'importData', 'fetchArt', 'window'];
const api = Object.fromEntries(METHODS.map((m) => [m, (...a) => ipcRenderer.invoke(m, ...a)]));
api.on = (fn) => ipcRenderer.on('event', (_e, data) => fn(data));
api.pathOf = (file) => webUtils.getPathForFile(file);
contextBridge.exposeInMainWorld('monolith', api);
