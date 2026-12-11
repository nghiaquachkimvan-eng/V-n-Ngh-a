const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_TITLE = 'Multi-Project Management System — Quản Lý Tiến Độ Đa Dự Án';
const isDev = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');

let mainWindow = null;

// Ensure single instance on Windows 10/11
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getBackupDir() {
  const dir = path.join(app.getPath('userData'), 'backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function buildAppMenu() {
  const template = [
    {
      label: 'Tệp & Dữ liệu',
      submenu: [
        {
          label: 'Sao lưu dữ liệu (.json)...',
          accelerator: 'CmdOrCtrl+S',
          click: () => mainWindow?.webContents.send('mpms:menu-action', 'open-backup'),
        },
        {
          label: 'Xuất báo cáo Excel (10 Sheet)',
          accelerator: 'CmdOrCtrl+E',
          click: () => mainWindow?.webContents.send('mpms:menu-action', 'export-excel'),
        },
        {
          label: 'Nhập dữ liệu từ Excel...',
          accelerator: 'CmdOrCtrl+I',
          click: () => mainWindow?.webContents.send('mpms:menu-action', 'import-excel'),
        },
        { type: 'separator' },
        {
          label: 'Mở thư mục dữ liệu sao lưu',
          click: () => {
            const dir = getBackupDir();
            void shell.openPath(dir);
          },
        },
        { type: 'separator' },
        { label: 'Thoát phần mềm', role: 'quit', accelerator: 'Alt+F4' },
      ],
    },
    {
      label: 'Chỉnh sửa',
      submenu: [
        { label: 'Hoàn tác', role: 'undo' },
        { label: 'Làm lại', role: 'redo' },
        { type: 'separator' },
        { label: 'Cắt', role: 'cut' },
        { label: 'Sao chép', role: 'copy' },
        { label: 'Dán', role: 'paste' },
        { label: 'Chọn tất cả', role: 'selectAll' },
      ],
    },
    {
      label: 'Hiển thị',
      submenu: [
        { label: 'Tải lại giao diện', role: 'reload' },
        { type: 'separator' },
        { label: 'Phóng to', role: 'zoomIn' },
        { label: 'Thu nhỏ', role: 'zoomOut' },
        { label: 'Kích thước mặc định', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Toàn màn hình', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Trợ giúp',
      submenu: [
        {
          label: 'Thông tin phần mềm',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Thông tin hệ thống',
              message: 'Multi-Project Management System (MPMS Desktop)',
              detail: `Phiên bản: ${app.getVersion()}\nNền tảng: Electron ${process.versions.electron}\nThư mục dữ liệu cục bộ: ${app.getPath('userData')}`,
              buttons: ['Đóng'],
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  const iconPath = path.join(__dirname, 'resources/icon.png');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: APP_TITLE,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0F1E36',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Prevent arbitrary external browser popups inside app window
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC handlers for native Windows backup & restore
ipcMain.handle('mpms:get-app-info', () => ({
  isElectron: true,
  version: app.getVersion(),
  userDataPath: app.getPath('userData'),
  backupDir: getBackupDir(),
  platform: process.platform,
}));

ipcMain.handle('mpms:save-backup-file', async (_event, payload) => {
  const { defaultFileName, jsonContent } = payload || {};
  if (!jsonContent) return { canceled: true };

  // Also keep an automatic internal snapshot in userData/backups
  const autoPath = path.join(getBackupDir(), defaultFileName || `MPMS_BACKUP_${Date.now()}.json`);
  fs.writeFileSync(autoPath, jsonContent, 'utf8');

  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Lưu tệp sao lưu dữ liệu MPMS',
    defaultPath: path.join(app.getPath('documents'), defaultFileName || 'MPMS_BACKUP.json'),
    filters: [{ name: 'Tệp sao lưu JSON', extensions: ['json'] }],
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true, autoBackupPath: autoPath };
  }

  fs.writeFileSync(result.filePath, jsonContent, 'utf8');
  return { canceled: false, filePath: result.filePath, autoBackupPath: autoPath };
});

ipcMain.handle('mpms:open-backup-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Chọn tệp sao lưu dữ liệu để phục hồi',
    defaultPath: getBackupDir(),
    properties: ['openFile'],
    filters: [{ name: 'Tệp sao lưu JSON', extensions: ['json'] }],
  });

  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }

  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, 'utf8');
  return { canceled: false, filePath, content };
});

app.whenReady().then(() => {
  app.setAppUserModelId('vn.enterprise.mpms');
  buildAppMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
