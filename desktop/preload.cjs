const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mo3enDesktop', {
  getSettings: () => ipcRenderer.invoke('mo3en:settings'),
  saveSettings: settings => ipcRenderer.invoke('mo3en:save-settings', settings),
  toggleFullscreen: () => ipcRenderer.invoke('mo3en:fullscreen'),
  onFullscreen: callback => {
    ipcRenderer.on('mo3en:fullscreen-changed', (_event, active) => callback(active))
  },
  notify: (title, message) => ipcRenderer.invoke('mo3en:notify', title, message)
})
