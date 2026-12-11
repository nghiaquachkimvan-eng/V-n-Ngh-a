export type ElectronMenuAction = 'open-backup' | 'export-excel' | 'import-excel';

export interface ElectronAppInfo {
  isElectron: boolean;
  version: string;
  userDataPath: string;
  backupDir: string;
  platform: string;
}

export interface ElectronSaveBackupResult {
  canceled: boolean;
  filePath?: string;
  autoBackupPath?: string;
}

export interface ElectronOpenBackupResult {
  canceled: boolean;
  filePath?: string;
  content?: string;
}

export interface ElectronBridgeAPI {
  isElectron: boolean;
  getAppInfo: () => Promise<ElectronAppInfo>;
  saveBackupFile: (defaultFileName: string, jsonContent: string) => Promise<ElectronSaveBackupResult>;
  openBackupFile: () => Promise<ElectronOpenBackupResult>;
  onMenuAction: (callback: (action: ElectronMenuAction) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronBridgeAPI;
  }
}

export {};
