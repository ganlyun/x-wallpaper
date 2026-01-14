const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('get-state'),
  fetchNew: (opts) => ipcRenderer.invoke('fetch-new', opts || {}),
  setPrefs: (prefs) => ipcRenderer.invoke('set-prefs', prefs),
  setWallpaper: (opts) => ipcRenderer.invoke('set-wallpaper', opts || {})
});
