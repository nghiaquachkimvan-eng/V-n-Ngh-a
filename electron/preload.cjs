const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('mpms:get-app-info'),
  saveBackupFile: (defaultFileName, jsonContent) =>
    ipcRenderer.invoke('mpms:save-backup-file', { defaultFileName, jsonContent }),
  openBackupFile: () => ipcRenderer.invoke('mpms:open-backup-file'),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('mpms:menu-action', listener);
    return () => ipcRenderer.removeListener('mpms:menu-action', listener);
  },
});
