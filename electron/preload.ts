import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ConnectedDevice,
  ConnectedDeviceKind,
  DeviceFileEntry,
  GanuuAPI,
  MemoryItem,
  ProtocolMode,
  ReminderItem,
  SendMessagePayload,
  SmartDevice,
  SmartDevicePatch,
  ToolExecutionLog,
} from '../shared/types';

const api: GanuuAPI = {
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  setAlwaysOnTop: (flag: boolean) =>
    ipcRenderer.invoke('window:always-on-top', flag),

  getTelemetry: () => ipcRenderer.invoke('system:telemetry'),
  captureScreen: () => ipcRenderer.invoke('vision:capture-screen'),

  synthesizeSpeech: (text: string, protocol: ProtocolMode) =>
    ipcRenderer.invoke('voice:synthesize', text, protocol),
  transcribeAudio: (wavBase64: string) =>
    ipcRenderer.invoke('voice:transcribe', wavBase64),

  sendMessage: (payload: SendMessagePayload) =>
    ipcRenderer.invoke('ai:send-message', payload),
  testAIConnection: (params) =>
    ipcRenderer.invoke('ai:test-connection', params),
  runProactiveScan: (imageDataUrl?: string) =>
    ipcRenderer.invoke('ai:proactive-scan', imageDataUrl),
  approveCommand: (approvalId: string, approved: boolean) =>
    ipcRenderer.invoke('ai:approve-command', approvalId, approved),
  getChatHistory: () => ipcRenderer.invoke('ai:get-history'),
  clearChatHistory: () => ipcRenderer.invoke('ai:clear-history'),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:save', partial),

  getMemories: () => ipcRenderer.invoke('memory:get'),
  addMemory: (content: string, category?: MemoryItem['category']) =>
    ipcRenderer.invoke('memory:add', content, category),
  deleteMemory: (id: string) => ipcRenderer.invoke('memory:delete', id),

  getReminders: () => ipcRenderer.invoke('reminders:get'),
  addReminder: (title: string, dueAt: number) =>
    ipcRenderer.invoke('reminders:add', title, dueAt),
  toggleReminder: (id: string) => ipcRenderer.invoke('reminders:toggle', id),
  deleteReminder: (id: string) => ipcRenderer.invoke('reminders:delete', id),

  getSmartDevices: () => ipcRenderer.invoke('home:get-devices'),
  controlSmartDevice: (deviceIdOrName: string, patch: SmartDevicePatch) =>
    ipcRenderer.invoke('home:control', deviceIdOrName, patch),
  addSmartDevice: (device: Omit<SmartDevice, 'id' | 'lastUpdated'>) =>
    ipcRenderer.invoke('home:add-device', device),
  deleteSmartDevice: (id: string) =>
    ipcRenderer.invoke('home:delete-device', id),
  runSmartScene: (scene) => ipcRenderer.invoke('home:run-scene', scene),

  getMeshInfo: () => ipcRenderer.invoke('mesh:get-info'),
  getConnectedDevices: () => ipcRenderer.invoke('mesh:get-devices'),
  addConnectedDevice: (device: {
    name: string;
    kind: ConnectedDeviceKind;
    os?: string;
    ipAddress?: string;
    peerUrl?: string;
    pin?: string;
    rootPath?: string;
    notes?: string;
  }) => ipcRenderer.invoke('mesh:add-device', device),
  deleteConnectedDevice: (id: string) =>
    ipcRenderer.invoke('mesh:delete-device', id),
  listDeviceFiles: (deviceId: string, subPath?: string) =>
    ipcRenderer.invoke('mesh:list-files', deviceId, subPath),
  searchAllDeviceFiles: (
    query: string,
    category?: DeviceFileEntry['category'] | 'all'
  ) => ipcRenderer.invoke('mesh:search-files', query, category),
  previewDeviceFile: (deviceId: string, relativePath: string) =>
    ipcRenderer.invoke('mesh:preview-file', deviceId, relativePath),
  openDeviceFileOnLaptop: (deviceId: string, relativePath: string) =>
    ipcRenderer.invoke('mesh:open-file', deviceId, relativePath),

  quickAction: (action: string, payload?: string) =>
    ipcRenderer.invoke('system:quick-action', action, payload),

  onReminderDue: (callback: (reminder: ReminderItem) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, rem: ReminderItem) =>
      callback(rem);
    ipcRenderer.on('ganuu:reminder-due', listener);
    return () => ipcRenderer.removeListener('ganuu:reminder-due', listener);
  },

  onToolActivity: (callback: (log: ToolExecutionLog) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      log: ToolExecutionLog
    ) => callback(log);
    ipcRenderer.on('ganuu:tool-activity', listener);
    return () => ipcRenderer.removeListener('ganuu:tool-activity', listener);
  },

  onGlobalHotkey: (callback: (action: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) =>
      callback(action);
    ipcRenderer.on('ganuu:hotkey', listener);
    return () => ipcRenderer.removeListener('ganuu:hotkey', listener);
  },

  onDevicesChanged: (callback: (devices: ConnectedDevice[]) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      devs: ConnectedDevice[]
    ) => callback(devs);
    ipcRenderer.on('ganuu:devices-changed', listener);
    return () => ipcRenderer.removeListener('ganuu:devices-changed', listener);
  },

  onRemoteCommand: (callback: (text: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, text: string) =>
      callback(text);
    ipcRenderer.on('ganuu:remote-command', listener);
    return () => ipcRenderer.removeListener('ganuu:remote-command', listener);
  },
};

contextBridge.exposeInMainWorld('ganuu', api);
