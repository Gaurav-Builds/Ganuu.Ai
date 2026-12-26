import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Notification,
  session,
} from 'electron';
import path from 'node:path';
import type {
  AppSettings,
  ConnectedDeviceKind,
  DeviceFileEntry,
  MemoryItem,
  ProtocolMode,
  SendMessagePayload,
  SmartDevice,
  SmartDevicePatch,
} from '../shared/types';
import { storage } from './services/storage';
import { getSystemTelemetry } from './services/telemetry';
import {
  capturePrimaryScreen,
  mediaControl,
  openApplication,
  openUrl,
  resolveCommandApproval,
} from './services/pcControl';
import {
  processUserMessage,
  runProactiveVisionScan,
  testAIConnection,
} from './services/aiBrain';
import { loadDotEnv, saveGeminiKeyToDotEnv } from './services/envLoader';
import {
  synthesizeNeuralSpeech,
  transcribeAudioWav,
} from './services/voiceService';
import {
  addSmartDevice,
  controlSmartDevice,
  deleteSmartDevice,
  getSmartDevices,
  runSmartScene,
} from './services/smartHome';
import { deviceMesh } from './services/deviceMesh';

let mainWindow: BrowserWindow | null = null;
let reminderTimer: NodeJS.Timeout | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 880,
    minWidth: 1060,
    minHeight: 700,
    frame: false,
    backgroundColor: '#040812',
    title: 'Ganuu.Ai',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      const allowed = new Set([
        'media',
        'audioCapture',
        'mediaKeySystem',
        'notifications',
      ]);
      callback(allowed.has(permission));
    }
  );

  const isDev =
    process.argv.includes('--dev') || Boolean(process.env.VITE_DEV_SERVER_URL);
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

  if (isDev) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startReminderDaemon() {
  if (reminderTimer) clearInterval(reminderTimer);
  reminderTimer = setInterval(() => {
    const now = Date.now();
    const reminders = storage.getReminders();
    for (const rem of reminders) {
      if (!rem.completed && !rem.notified && rem.dueAt <= now) {
        storage.markReminderNotified(rem.id);

        if (Notification.isSupported()) {
          new Notification({
            title: 'GANUU AI // TACTICAL REMINDER',
            body: rem.title,
          }).show();
        }

        mainWindow?.webContents.send('ganuu:reminder-due', {
          ...rem,
          notified: true,
        });
      }
    }
  }, 5000);
}

function registerIpcHandlers() {
  // Window Controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:always-on-top', (_e, flag: boolean) => {
    mainWindow?.setAlwaysOnTop(Boolean(flag));
    return Boolean(flag);
  });

  // Telemetry & Vision
  ipcMain.handle('system:telemetry', () => getSystemTelemetry());
  ipcMain.handle('vision:capture-screen', () => capturePrimaryScreen());

  // Neural Voice Engine (TTS + STT)
  ipcMain.handle('voice:synthesize', (_e, text: string, protocol: ProtocolMode) =>
    synthesizeNeuralSpeech(text, protocol)
  );
  ipcMain.handle('voice:transcribe', (_e, wavBase64: string) =>
    transcribeAudioWav(wavBase64)
  );

  // AI Brain
  ipcMain.handle('ai:send-message', (_e, payload: SendMessagePayload) =>
    processUserMessage(payload, (log) => {
      mainWindow?.webContents.send('ganuu:tool-activity', log);
    })
  );
  ipcMain.handle(
    'ai:test-connection',
    (
      _e,
      params: {
        provider: AppSettings['provider'];
        apiKey: string;
        model: string;
        customBaseUrl?: string;
      }
    ) => testAIConnection(params)
  );
  ipcMain.handle('ai:proactive-scan', (_e, imageDataUrl?: string) =>
    runProactiveVisionScan(imageDataUrl)
  );
  ipcMain.handle(
    'ai:approve-command',
    (_e, approvalId: string, approved: boolean) =>
      resolveCommandApproval(approvalId, approved)
  );
  ipcMain.handle('ai:get-history', () => storage.getChatHistory());
  ipcMain.handle('ai:clear-history', () => storage.clearChatHistory());

  // Settings
  ipcMain.handle('settings:get', () => storage.getSettings());
  ipcMain.handle('settings:save', (_e, partial: Partial<AppSettings>) => {
    const saved = storage.saveSettings(partial);
    if (saved.provider === 'gemini' && saved.apiKey.trim()) {
      saveGeminiKeyToDotEnv(saved.apiKey, saved.model);
    }
    return saved;
  });

  // Memory & Reminders
  ipcMain.handle('memory:get', () => storage.getMemories());
  ipcMain.handle(
    'memory:add',
    (_e, content: string, category?: MemoryItem['category']) =>
      storage.addMemory(content, category)
  );
  ipcMain.handle('memory:delete', (_e, id: string) => storage.deleteMemory(id));

  ipcMain.handle('reminders:get', () => storage.getReminders());
  ipcMain.handle('reminders:add', (_e, title: string, dueAt: number) =>
    storage.addReminder(title, dueAt)
  );
  ipcMain.handle('reminders:toggle', (_e, id: string) =>
    storage.toggleReminder(id)
  );
  ipcMain.handle('reminders:delete', (_e, id: string) =>
    storage.deleteReminder(id)
  );

  // Smart Home Control
  ipcMain.handle('home:get-devices', () => getSmartDevices());
  ipcMain.handle(
    'home:control',
    (_e, deviceIdOrName: string, patch: SmartDevicePatch) =>
      controlSmartDevice(deviceIdOrName, patch)
  );
  ipcMain.handle(
    'home:add-device',
    (_e, device: Omit<SmartDevice, 'id' | 'lastUpdated'>) =>
      addSmartDevice(device)
  );
  ipcMain.handle('home:delete-device', (_e, id: string) =>
    deleteSmartDevice(id)
  );
  ipcMain.handle(
    'home:run-scene',
    (_e, scene: 'movie' | 'work' | 'goodnight' | 'all_on' | 'all_off') =>
      runSmartScene(scene)
  );

  // Connected Devices & Universal File Mesh
  ipcMain.handle('mesh:get-info', () => deviceMesh.getMeshInfo());
  ipcMain.handle('mesh:get-devices', () => deviceMesh.getConnectedDevices());
  ipcMain.handle(
    'mesh:add-device',
    (
      _e,
      device: {
        name: string;
        kind: ConnectedDeviceKind;
        os?: string;
        ipAddress?: string;
        peerUrl?: string;
        pin?: string;
        rootPath?: string;
        notes?: string;
      }
    ) => deviceMesh.addConnectedDevice(device)
  );
  ipcMain.handle('mesh:delete-device', (_e, id: string) =>
    deviceMesh.deleteConnectedDevice(id)
  );
  ipcMain.handle('mesh:list-files', (_e, deviceId: string, subPath?: string) =>
    deviceMesh.listDeviceFiles(deviceId, subPath)
  );
  ipcMain.handle(
    'mesh:search-files',
    (_e, query: string, category?: DeviceFileEntry['category'] | 'all') =>
      deviceMesh.searchAllDeviceFiles(query, category)
  );
  ipcMain.handle(
    'mesh:preview-file',
    (_e, deviceId: string, relativePath: string) =>
      deviceMesh.previewDeviceFile(deviceId, relativePath)
  );
  ipcMain.handle(
    'mesh:open-file',
    (_e, deviceId: string, relativePath: string) =>
      deviceMesh.openDeviceFileOnLaptop(deviceId, relativePath)
  );

  // Quick PC Actions
  ipcMain.handle(
    'system:quick-action',
    async (_e, action: string, payload?: string) => {
      switch (action) {
        case 'open-app':
          return openApplication(payload || 'notepad');
        case 'open-url':
          return openUrl(payload || 'https://aistudio.google.com/apikey');
        case 'media':
          return mediaControl(
            (payload || 'play_pause') as
              | 'play_pause'
              | 'next'
              | 'previous'
              | 'mute'
              | 'volume_up'
              | 'volume_down'
          );
        default:
          return { ok: false, message: `Unknown quick action: ${action}` };
      }
    }
  );
}

app.whenReady().then(() => {
  loadDotEnv();
  storage.init();
  registerIpcHandlers();

  deviceMesh.setCallbacks({
    onDevicesChanged: (devices) => {
      mainWindow?.webContents.send('ganuu:devices-changed', devices);
    },
    onRemoteCommand: (text) => {
      mainWindow?.webContents.send('ganuu:remote-command', text);
    },
  });
  deviceMesh.startServer();

  createWindow();
  startReminderDaemon();

  globalShortcut.register('Alt+Space', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('ganuu:hotkey', 'toggle-voice');
    }
  });

  globalShortcut.register('CommandOrControl+Shift+U', () => {
    mainWindow?.webContents.send('ganuu:hotkey', 'toggle-protocol');
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  deviceMesh.stopServer();
  if (reminderTimer) clearInterval(reminderTimer);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
