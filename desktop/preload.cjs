const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mo3enDesktop', {
  getSettings: () => ipcRenderer.invoke('mo3en:settings'),
  saveSettings: settings => ipcRenderer.invoke('mo3en:save-settings', settings),
  setDisplayMode: mode => ipcRenderer.invoke('mo3en:display-mode', mode),
  onDisplayMode: callback => {
    ipcRenderer.on('mo3en:display-mode-changed', (_event, mode) => callback(mode))
  },
  windowControl: control => ipcRenderer.invoke('mo3en:window-control', control),
  getCity: () => ipcRenderer.invoke('mo3en:city'),
  saveCity: city => ipcRenderer.invoke('mo3en:save-city', city),
  notify: (title, message) => ipcRenderer.invoke('mo3en:notify', title, message)
})
