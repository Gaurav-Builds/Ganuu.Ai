export type ProtocolMode = 'jarvis' | 'ultron';

export type AIProvider = 'gemini' | 'openai' | 'anthropic' | 'custom';

export type AssistantState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'executing'
  | 'speaking'
  | 'watching';

export interface AppSettings {
  assistantName: string;
  userName: string;
  protocol: ProtocolMode;
  provider: AIProvider;
  apiKey: string;
  model: string;
  customBaseUrl: string;
  wakeWordEnabled: boolean;
  wakeWords: string[];
  voiceEnabled: boolean;
  voiceName: string;
  neuralVoiceName: string;
  voiceRate: number;
  voicePitch: number;
  proactiveWatchEnabled: boolean;
  proactiveIntervalSec: number;
  safeCommandMode: boolean;
  defaultCity: string;
  homeAssistantUrl: string;
  homeAssistantToken: string;
  meshPort: number;
  meshPin: string;
  deviceName: string;
}

export interface SystemTelemetry {
  cpuUsage: number; // 0-100
  cpuModel: string;
  cpuCores: number;
  memUsedGb: number;
  memTotalGb: number;
  memUsage: number; // 0-100
  diskUsedGb: number;
  diskTotalGb: number;
  diskUsage: number; // 0-100
  batteryPercent: number | null;
  isCharging: boolean;
  uptimeSeconds: number;
  hostname: string;
  platform: string;
  osRelease: string;
  networkOnline: boolean;
  topProcesses: Array<{ name: string; cpu: number; memMb: number }>;
  timestamp: number;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: 'fact' | 'preference' | 'project' | 'note' | 'device';
  createdAt: number;
}

export interface ReminderItem {
  id: string;
  title: string;
  dueAt: number;
  completed: boolean;
  notified: boolean;
  createdAt: number;
}

// ============================================================
// SMART HOME / IOT TYPES
// ============================================================
export type SmartDeviceType =
  | 'light'
  | 'fan'
  | 'ac'
  | 'tv'
  | 'appliance'
  | 'plug';

export interface SmartDevice {
  id: string;
  name: string;
  room: string;
  type: SmartDeviceType;
  isOn: boolean;
  brightness?: number; // 0-100 for lights
  speed?: number; // 1-5 for fans
  temperature?: number; // 16-30 for AC
  integration: 'virtual' | 'home_assistant' | 'webhook';
  entityId?: string; // Home Assistant entity_id e.g. light.bedroom
  onUrl?: string; // ESP32 / Tasmota / Webhook URL for ON
  offUrl?: string; // ESP32 / Tasmota / Webhook URL for OFF
  lastUpdated: number;
}

export interface SmartDevicePatch {
  isOn?: boolean;
  brightness?: number;
  speed?: number;
  temperature?: number;
}

// ============================================================
// CONNECTED DEVICES & UNIVERSAL FILE MESH TYPES
// ============================================================
export type ConnectedDeviceKind = 'local' | 'phone' | 'laptop' | 'tablet' | 'drive';

export interface ConnectedDevice {
  id: string;
  name: string;
  kind: ConnectedDeviceKind;
  os: string;
  ipAddress: string;
  peerUrl?: string; // e.g. http://192.168.1.42:4777 for peer laptops
  pin?: string;
  rootPath?: string; // For local / mounted USB / shared network folders
  status: 'online' | 'offline';
  lastSeen: number;
  syncedFileCount: number;
  notes?: string;
}

export interface DeviceFileEntry {
  id: string;
  deviceId: string;
  deviceName: string;
  name: string;
  relativePath: string;
  fullPath?: string;
  isDirectory: boolean;
  size: number;
  mimeType: string;
  category: 'image' | 'document' | 'video' | 'audio' | 'folder' | 'other';
  modifiedAt: number;
  source: 'local-fs' | 'vault' | 'peer';
}

export interface DeviceMeshInfo {
  running: boolean;
  port: number;
  pin: string;
  localIp: string;
  portalUrl: string;
  deviceName: string;
}

export interface FilePreviewResult {
  ok: boolean;
  name: string;
  mimeType: string;
  category: DeviceFileEntry['category'];
  dataUrl?: string;
  textContent?: string;
  size?: number;
  error?: string;
}

// ============================================================
// CHAT, TOOLS & IPC TYPES
// ============================================================
export interface ToolExecutionLog {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'running' | 'completed' | 'blocked' | 'error';
  result?: string;
  timestamp: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  protocol?: ProtocolMode;
  timestamp: number;
  imageDataUrl?: string;
  toolLogs?: ToolExecutionLog[];
  isProactive?: boolean;
}

export interface PendingCommandApproval {
  id: string;
  command: string;
  reason: string;
  createdAt: number;
}

export interface SendMessagePayload {
  text: string;
  imageDataUrl?: string;
  includeScreen?: boolean;
  protocol: ProtocolMode;
}

export interface SendMessageResponse {
  reply: string;
  protocolChanged?: ProtocolMode;
  toolLogs: ToolExecutionLog[];
  capturedScreenUrl?: string;
  pendingApproval?: PendingCommandApproval;
  memoriesUpdated?: boolean;
  remindersUpdated?: boolean;
  smartHomeUpdated?: boolean;
  devicesUpdated?: boolean;
}

export interface ScreenCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  sourceName: string;
}

export interface GanuuAPI {
  // Window controls
  minimizeWindow: () => Promise<void>;
  maximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;

  // Telemetry & Vision
  getTelemetry: () => Promise<SystemTelemetry>;
  captureScreen: () => Promise<ScreenCaptureResult>;

  // Reliable Voice Engine (Main process Neural TTS + STT)
  synthesizeSpeech: (
    text: string,
    protocol: ProtocolMode
  ) => Promise<{ ok: boolean; audioDataUrl?: string; engine?: string; error?: string }>;
  transcribeAudio: (
    wavBase64: string
  ) => Promise<{ ok: boolean; text: string; engine?: string; error?: string }>;

  // AI & Chat
  sendMessage: (payload: SendMessagePayload) => Promise<SendMessageResponse>;
  testAIConnection: (params: {
    provider: AIProvider;
    apiKey: string;
    model: string;
    customBaseUrl?: string;
  }) => Promise<{ ok: boolean; message: string; latencyMs: number; resolvedModel?: string }>;
  runProactiveScan: (imageDataUrl?: string) => Promise<{
    alert: string | null;
    capturedScreenUrl?: string;
  }>;
  approveCommand: (
    approvalId: string,
    approved: boolean
  ) => Promise<{ ok: boolean; output: string }>;
  getChatHistory: () => Promise<ChatMessage[]>;
  clearChatHistory: () => Promise<void>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;

  // Memory & Reminders
  getMemories: () => Promise<MemoryItem[]>;
  addMemory: (
    content: string,
    category?: MemoryItem['category']
  ) => Promise<MemoryItem>;
  deleteMemory: (id: string) => Promise<void>;
  getReminders: () => Promise<ReminderItem[]>;
  addReminder: (title: string, dueAt: number) => Promise<ReminderItem>;
  toggleReminder: (id: string) => Promise<ReminderItem[]>;
  deleteReminder: (id: string) => Promise<void>;

  // Smart Home Control (Lights, Fans, AC, Appliances)
  getSmartDevices: () => Promise<SmartDevice[]>;
  controlSmartDevice: (
    deviceIdOrName: string,
    patch: SmartDevicePatch
  ) => Promise<{ ok: boolean; message: string; devices: SmartDevice[] }>;
  addSmartDevice: (
    device: Omit<SmartDevice, 'id' | 'lastUpdated'>
  ) => Promise<SmartDevice[]>;
  deleteSmartDevice: (id: string) => Promise<SmartDevice[]>;
  runSmartScene: (
    scene: 'movie' | 'work' | 'goodnight' | 'all_on' | 'all_off'
  ) => Promise<{ ok: boolean; message: string; devices: SmartDevice[] }>;

  // Connected Devices & Universal File Access Mesh
  getMeshInfo: () => Promise<DeviceMeshInfo>;
  getConnectedDevices: () => Promise<ConnectedDevice[]>;
  addConnectedDevice: (device: {
    name: string;
    kind: ConnectedDeviceKind;
    os?: string;
    ipAddress?: string;
    peerUrl?: string;
    pin?: string;
    rootPath?: string;
    notes?: string;
  }) => Promise<ConnectedDevice>;
  deleteConnectedDevice: (id: string) => Promise<ConnectedDevice[]>;
  listDeviceFiles: (
    deviceId: string,
    subPath?: string
  ) => Promise<{ ok: boolean; files: DeviceFileEntry[]; currentPath: string; error?: string }>;
  searchAllDeviceFiles: (
    query: string,
    category?: DeviceFileEntry['category'] | 'all'
  ) => Promise<DeviceFileEntry[]>;
  previewDeviceFile: (
    deviceId: string,
    relativePath: string
  ) => Promise<FilePreviewResult>;
  openDeviceFileOnLaptop: (
    deviceId: string,
    relativePath: string
  ) => Promise<{ ok: boolean; message: string }>;

  // Quick PC Actions
  quickAction: (
    action: string,
    payload?: string
  ) => Promise<{ ok: boolean; message: string }>;

  // Events from Main
  onReminderDue: (callback: (reminder: ReminderItem) => void) => () => void;
  onToolActivity: (callback: (log: ToolExecutionLog) => void) => () => void;
  onGlobalHotkey: (callback: (action: string) => void) => () => void;
  onDevicesChanged: (callback: (devices: ConnectedDevice[]) => void) => () => void;
  onRemoteCommand: (callback: (text: string) => void) => () => void;
}

declare global {
  interface Window {
    ganuu: GanuuAPI;
  }
}
