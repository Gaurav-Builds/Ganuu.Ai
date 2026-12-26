import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppSettings,
  ChatMessage,
  ConnectedDevice,
  MemoryItem,
  ReminderItem,
  SmartDevice,
} from '../../shared/types';
import { DEFAULT_SMART_DEVICES } from './smartHome';
import { readDotEnvMap } from './envLoader';

interface StoreData {
  settings: AppSettings;
  memories: MemoryItem[];
  reminders: ReminderItem[];
  chatHistory: ChatMessage[];
  smartDevices: SmartDevice[];
  connectedDevices: ConnectedDevice[];
}

function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export const DEFAULT_SETTINGS: AppSettings = {
  assistantName: 'Ganuu.Ai',
  userName: 'Sir',
  protocol: 'jarvis',
  provider: 'gemini',
  apiKey: process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || '',
  model: 'gemini-3.5-flash-lite',
  customBaseUrl: 'https://api.openai.com/v1',
  wakeWordEnabled: false,
  wakeWords: ['ganuu', 'jarvis', 'ultron'],
  voiceEnabled: true,
  voiceName: '',
  neuralVoiceName: '',
  voiceRate: 1.04,
  voicePitch: 0.95,
  proactiveWatchEnabled: false,
  proactiveIntervalSec: 45,
  safeCommandMode: true,
  defaultCity: 'New Delhi',
  homeAssistantUrl: '',
  homeAssistantToken: '',
  meshPort: 4777,
  meshPin: generatePin(),
  deviceName: os.hostname() || 'Primary Laptop',
};

const DEFAULT_STORE: StoreData = {
  settings: DEFAULT_SETTINGS,
  memories: [
    {
      id: 'mem-boot-1',
      content:
        'GANUU AI initialized with J.A.R.V.I.S. & U.L.T.R.O.N. protocols, Smart Home control, full Laptop voice automation, and Cross-Device Neural Mesh.',
      category: 'fact',
      createdAt: Date.now(),
    },
  ],
  reminders: [],
  chatHistory: [],
  smartDevices: DEFAULT_SMART_DEVICES,
  connectedDevices: [
    {
      id: 'local-host',
      name: `${os.hostname() || 'This Laptop'} (Primary)`,
      kind: 'local',
      os: `Windows ${os.release()}`,
      ipAddress: '127.0.0.1',
      rootPath: os.homedir(),
      status: 'online',
      lastSeen: Date.now(),
      syncedFileCount: 0,
      notes: 'Current host laptop running GANUU AI Core.',
    },
  ],
};

class StorageService {
  private filePath = '';
  private data: StoreData = structuredClone(DEFAULT_STORE);

  init() {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    this.filePath = path.join(dir, 'ganuu-store.json');

    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreData>;
        const mergedSettings: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
        };
        if (!mergedSettings.assistantName || mergedSettings.assistantName === 'GANUU') {
          mergedSettings.assistantName = 'Ganuu.Ai';
        }
        if (
          mergedSettings.provider === 'gemini' &&
          mergedSettings.apiKey &&
          /\s/.test(mergedSettings.apiKey.trim())
        ) {
          mergedSettings.apiKey = '';
        }
        // Always sync valid GEMINI_API_KEY from .env / environment
        const dotEnv = readDotEnvMap();
        const envGeminiKey = (dotEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
        const envGeminiModel = (dotEnv.GEMINI_MODEL || process.env.GEMINI_MODEL || '').trim();
        let needsPersist = false;

        if (envGeminiKey && envGeminiKey !== 'your_gemini_api_key_here') {
          if (!mergedSettings.apiKey.trim() || mergedSettings.provider === 'gemini') {
            mergedSettings.provider = 'gemini';
            mergedSettings.apiKey = envGeminiKey;
            needsPersist = true;
          }
          if (envGeminiModel) {
            mergedSettings.model = envGeminiModel;
            needsPersist = true;
          }
        }
        if (
          mergedSettings.provider === 'gemini' &&
          (mergedSettings.model === 'gemini-2.5-flash' ||
            mergedSettings.model === 'gemini-2.0-flash')
        ) {
          mergedSettings.model = 'gemini-3.5-flash-lite';
          needsPersist = true;
        }
        if (!mergedSettings.meshPin) mergedSettings.meshPin = generatePin();
        if (!mergedSettings.meshPort) mergedSettings.meshPort = 4777;
        if (!mergedSettings.deviceName) {
          mergedSettings.deviceName = os.hostname() || 'Primary Laptop';
        }

        const loadedDevices =
          Array.isArray(parsed.connectedDevices) && parsed.connectedDevices.length > 0
            ? parsed.connectedDevices
            : DEFAULT_STORE.connectedDevices;

        // Always keep local-host present
        if (!loadedDevices.some((d) => d.id === 'local-host')) {
          loadedDevices.unshift(DEFAULT_STORE.connectedDevices[0]);
        }

        this.data = {
          settings: mergedSettings,
          memories: Array.isArray(parsed.memories)
            ? parsed.memories
            : DEFAULT_STORE.memories,
          reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
          chatHistory: Array.isArray(parsed.chatHistory)
            ? parsed.chatHistory.slice(-80)
            : [],
          smartDevices:
            Array.isArray(parsed.smartDevices) && parsed.smartDevices.length > 0
              ? parsed.smartDevices
              : DEFAULT_SMART_DEVICES,
          connectedDevices: loadedDevices,
        };
        if (needsPersist) this.persist();
      } catch {
        this.data = structuredClone(DEFAULT_STORE);
        const dotEnv = readDotEnvMap();
        const envKey = (dotEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
        if (envKey) {
          this.data.settings.provider = 'gemini';
          this.data.settings.apiKey = envKey;
          this.data.settings.model = dotEnv.GEMINI_MODEL || 'gemini-3.5-flash-lite';
        }
        this.persist();
      }
    } else {
      const dotEnv = readDotEnvMap();
      const envGeminiKey = (dotEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
      if (envGeminiKey && envGeminiKey !== 'your_gemini_api_key_here') {
        this.data.settings.provider = 'gemini';
        this.data.settings.apiKey = envGeminiKey;
        this.data.settings.model = dotEnv.GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      }
      this.persist();
    }
  }

  private persist() {
    if (!this.filePath) return;
    try {
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      try {
        fs.writeFileSync(
          this.filePath,
          JSON.stringify(this.data, null, 2),
          'utf-8'
        );
      } catch {
        // Ignore write error
      }
    }
  }

  getSettings(): AppSettings {
    if (!this.data.settings.apiKey.trim()) {
      const dotEnv = readDotEnvMap();
      const envKey = (dotEnv.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
      if (envKey && !/\s/.test(envKey)) {
        this.data.settings.provider = 'gemini';
        this.data.settings.apiKey = envKey;
        this.data.settings.model =
          dotEnv.GEMINI_MODEL || this.data.settings.model || 'gemini-3.5-flash-lite';
        this.persist();
      }
    }
    return { ...this.data.settings };
  }

  saveSettings(partial: Partial<AppSettings>): AppSettings {
    const cleaned = { ...partial };
    if (typeof cleaned.apiKey === 'string') {
      cleaned.apiKey = cleaned.apiKey
        .trim()
        .replace(/^GEMINI_API_KEY\s*=\s*/i, '')
        .replace(/^["']|["']$/g, '');
    }
    this.data.settings = { ...this.data.settings, ...cleaned };
    this.persist();
    return this.getSettings();
  }

  getMemories(): MemoryItem[] {
    return [...this.data.memories];
  }

  addMemory(
    content: string,
    category: MemoryItem['category'] = 'fact'
  ): MemoryItem {
    const item: MemoryItem = {
      id: `mem-${crypto.randomUUID().slice(0, 8)}`,
      content: content.trim(),
      category,
      createdAt: Date.now(),
    };
    this.data.memories.unshift(item);
    this.data.memories = this.data.memories.slice(0, 200);
    this.persist();
    return item;
  }

  deleteMemory(id: string): void {
    this.data.memories = this.data.memories.filter((m) => m.id !== id);
    this.persist();
  }

  getReminders(): ReminderItem[] {
    return [...this.data.reminders].sort((a, b) => a.dueAt - b.dueAt);
  }

  addReminder(title: string, dueAt: number): ReminderItem {
    const item: ReminderItem = {
      id: `rem-${crypto.randomUUID().slice(0, 8)}`,
      title: title.trim(),
      dueAt,
      completed: false,
      notified: false,
      createdAt: Date.now(),
    };
    this.data.reminders.push(item);
    this.persist();
    return item;
  }

  toggleReminder(id: string): ReminderItem[] {
    this.data.reminders = this.data.reminders.map((r) =>
      r.id === id ? { ...r, completed: !r.completed } : r
    );
    this.persist();
    return this.getReminders();
  }

  markReminderNotified(id: string): void {
    this.data.reminders = this.data.reminders.map((r) =>
      r.id === id ? { ...r, notified: true } : r
    );
    this.persist();
  }

  deleteReminder(id: string): void {
    this.data.reminders = this.data.reminders.filter((r) => r.id !== id);
    this.persist();
  }

  // Smart Home persistence
  getSmartDevices(): SmartDevice[] {
    return [...this.data.smartDevices];
  }

  saveSmartDevices(devices: SmartDevice[]): SmartDevice[] {
    this.data.smartDevices = [...devices];
    this.persist();
    return this.getSmartDevices();
  }

  addSmartDevice(device: SmartDevice): SmartDevice[] {
    this.data.smartDevices.push(device);
    this.persist();
    return this.getSmartDevices();
  }

  deleteSmartDevice(id: string): SmartDevice[] {
    this.data.smartDevices = this.data.smartDevices.filter((d) => d.id !== id);
    this.persist();
    return this.getSmartDevices();
  }

  // Connected Devices Memory persistence
  getConnectedDevices(): ConnectedDevice[] {
    return [...this.data.connectedDevices];
  }

  upsertConnectedDevice(device: ConnectedDevice): ConnectedDevice {
    const idx = this.data.connectedDevices.findIndex((d) => d.id === device.id);
    if (idx >= 0) {
      this.data.connectedDevices[idx] = {
        ...this.data.connectedDevices[idx],
        ...device,
      };
    } else {
      this.data.connectedDevices.push(device);
      this.addMemory(
        `Connected device registered: "${device.name}" (${device.kind}, ${device.os}, IP ${device.ipAddress}).`,
        'device'
      );
    }
    this.persist();
    return device;
  }

  deleteConnectedDevice(id: string): ConnectedDevice[] {
    if (id === 'local-host') return this.getConnectedDevices();
    this.data.connectedDevices = this.data.connectedDevices.filter(
      (d) => d.id !== id
    );
    this.persist();
    return this.getConnectedDevices();
  }

  getChatHistory(): ChatMessage[] {
    return [...this.data.chatHistory];
  }

  appendChatMessage(msg: ChatMessage): void {
    const compact: ChatMessage = {
      ...msg,
      imageDataUrl: msg.imageDataUrl
        ? msg.imageDataUrl.slice(0, 120000)
        : undefined,
    };
    this.data.chatHistory.push(compact);
    this.data.chatHistory = this.data.chatHistory.slice(-60);
    this.persist();
  }

  clearChatHistory(): void {
    this.data.chatHistory = [];
    this.persist();
  }
}

export const storage = new StorageService();
