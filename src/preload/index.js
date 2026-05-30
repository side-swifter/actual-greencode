const { contextBridge, ipcRenderer } = require('electron');

// Bridge exposed to the renderer. AI calls stay behind IPC so the API key never
// leaves the Electron main process.
contextBridge.exposeInMainWorld('cognify', {
  ready: true,
  organizeTabs: (payload) => ipcRenderer.invoke('ai:organize-tabs', payload),
  workspace: {
    generate: (task) => ipcRenderer.invoke('workspace:generate', task)
  },
  relevance: {
    judge: (payload) => ipcRenderer.invoke('relevance:judge', payload)
  },
  browser: {
    onCommand: (callback) => {
      const handler = (_event, command) => callback(command);
      ipcRenderer.on('browser:command', handler);
      return () => ipcRenderer.removeListener('browser:command', handler);
    }
  },
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close')
  }
});
