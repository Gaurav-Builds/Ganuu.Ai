import crypto from 'node:crypto';
import type {
  AppSettings,
  ChatMessage,
  DeviceFileEntry,
  PendingCommandApproval,
  ProtocolMode,
  SendMessagePayload,
  SendMessageResponse,
  ToolExecutionLog,
} from '../../shared/types';
import { storage } from './storage';
import { getSystemTelemetry } from './telemetry';
import {
  adjustScreenBrightness,
  capturePrimaryScreen,
  closeApplication,
  createNoteFile,
  executePowerShell,
  getClipboardText,
  isCommandRisky,
  listDirectory,
  lockLaptop,
  mediaControl,
  openApplication,
  openUrl,
  playOnYouTube,
  queueCommandApproval,
  readLocalFile,
  runLaptopAutomation,
  setClipboardText,
  setScreenBrightness,
} from './pcControl';
import { fetchWebpageSummary, getWeather, webSearch } from './webTools';
import {
  controlSmartDevice,
  getSmartDevices,
  runSmartScene,
} from './smartHome';
import { deviceMesh } from './deviceMesh';

interface ToolSchema {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<
      string,
      { type: string; description: string; enum?: string[] }
    >;
    required?: string[];
  };
}

const TOOL_SCHEMAS: ToolSchema[] = [
  {
    name: 'control_smart_home',
    description:
      'Control smart home lights, fans, AC, TV, smart plugs, and home appliances by name or group (e.g. "bedroom light", "ceiling fan", "air conditioner", "all lights", "coffee maker").',
    parameters: {
      type: 'object',
      properties: {
        device: {
          type: 'string',
          description: 'Device name, room+type, or group like "all lights" or "all devices".',
        },
        state: {
          type: 'string',
          description: 'Turn device on or off.',
          enum: ['on', 'off'],
        },
        brightness: {
          type: 'number',
          description: 'Light brightness percentage 0 to 100.',
        },
        speed: {
          type: 'number',
          description: 'Fan speed level 1 to 5.',
        },
        temperature: {
          type: 'number',
          description: 'AC temperature in Celsius (16 to 30).',
        },
      },
      required: ['device'],
    },
  },
  {
    name: 'run_smart_home_scene',
    description:
      'Activate a whole-room smart home scene across lights, fans, TV, and AC.',
    parameters: {
      type: 'object',
      properties: {
        scene: {
          type: 'string',
          description: 'Scene preset name.',
          enum: ['movie', 'work', 'goodnight', 'all_on', 'all_off'],
        },
      },
      required: ['scene'],
    },
  },
  {
    name: 'laptop_control',
    description:
      'Perform full voice-driven laptop control: type text, press hotkeys (ctrl+c, ctrl+v, ctrl+s, ctrl+z, alt+tab), focus/list/minimize/close windows, save screenshot, change screen brightness, lock laptop, close an app, or play something on YouTube.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'Laptop control operation.',
          enum: [
            'type',
            'hotkey',
            'press',
            'scroll',
            'screenshot_save',
            'list_windows',
            'focus_window',
            'minimize_all',
            'switch_window',
            'close_active_window',
            'close_app',
            'brightness_set',
            'brightness_up',
            'brightness_down',
            'lock_laptop',
            'play_youtube',
          ],
        },
        value: {
          type: 'string',
          description: 'Text to type, hotkey string (e.g. "ctrl+s"), window/app name, YouTube query, or brightness number.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'list_connected_devices',
    description:
      'List all devices connected to GANUU AI device memory (host laptop, phones, tablets, peer laptops, linked drives) along with the LAN pairing portal URL and PIN.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'search_connected_device_files',
    description:
      'Search for any file, document, or picture across ALL connected devices (this laptop, paired phones/tablets, peer laptops, linked drives).',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Filename keyword to search for (leave empty to list recent files of a category).',
        },
        category: {
          type: 'string',
          description: 'Filter by file type.',
          enum: ['all', 'image', 'document', 'video', 'audio'],
        },
      },
    },
  },
  {
    name: 'open_connected_device_file',
    description:
      'Open a file, document, or picture from any connected device directly on this laptop.',
    parameters: {
      type: 'object',
      properties: {
        device_id: { type: 'string', description: 'Connected device ID (from search results).' },
        relative_path: { type: 'string', description: 'Relative path of the file on that device.' },
      },
      required: ['device_id', 'relative_path'],
    },
  },
  {
    name: 'get_system_status',
    description:
      'Get real-time Windows PC telemetry: CPU, RAM, disk, battery, uptime, and top processes.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'capture_screen',
    description:
      'Capture a fresh screenshot of the primary monitor so you can see what is on the screen.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'open_application',
    description:
      'Launch any Windows application by name (chrome, vscode, notepad, calculator, explorer, terminal, spotify, discord, whatsapp, camera, settings, word, excel).',
    parameters: {
      type: 'object',
      properties: {
        app_name: { type: 'string', description: 'Application name or executable.' },
      },
      required: ['app_name'],
    },
  },
  {
    name: 'open_url',
    description: 'Open a website URL in the default browser.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Full URL or domain.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'run_powershell',
    description:
      'Run a Windows PowerShell command. Read-only diagnostics run immediately; state-changing commands require operator approval.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'PowerShell command to execute.' },
        reason: { type: 'string', description: 'Brief explanation.' },
      },
      required: ['command', 'reason'],
    },
  },
  {
    name: 'media_control',
    description: 'Control Windows media playback and volume.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'Media control action.',
          enum: ['play_pause', 'next', 'previous', 'mute', 'volume_up', 'volume_down'],
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'list_directory',
    description: 'List files and folders inside a local Windows directory path.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory path (e.g. ~\\Desktop).' },
      },
    },
  },
  {
    name: 'read_file',
    description: 'Read a text or code file from the local machine.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to file.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'save_note_file',
    description: 'Create and save a markdown note file in Documents/Ganuu-AI-Notes.',
    parameters: {
      type: 'object',
      properties: {
        filename: { type: 'string', description: 'Short filename.' },
        content: { type: 'string', description: 'Note content.' },
      },
      required: ['filename', 'content'],
    },
  },
  {
    name: 'clipboard_action',
    description: 'Read from or copy text to the Windows clipboard.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', description: 'read or write', enum: ['read', 'write'] },
        text: { type: 'string', description: 'Text to copy.' },
      },
      required: ['mode'],
    },
  },
  {
    name: 'save_memory',
    description: 'Store an important long-term memory about the user or their devices.',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Fact or preference to remember.' },
        category: {
          type: 'string',
          description: 'Category.',
          enum: ['fact', 'preference', 'project', 'note', 'device'],
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'create_reminder',
    description: 'Schedule a reminder with Windows notification and spoken alert.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Reminder title.' },
        minutes_from_now: { type: 'number', description: 'Minutes from now.' },
      },
      required: ['title', 'minutes_from_now'],
    },
  },
  {
    name: 'web_search',
    description: 'Search the live web for facts, news, or information.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Search query.' } },
      required: ['query'],
    },
  },
  {
    name: 'get_weather',
    description: 'Get live weather conditions for a city.',
    parameters: {
      type: 'object',
      properties: { city: { type: 'string', description: 'City name.' } },
    },
  },
  {
    name: 'fetch_webpage',
    description: 'Read a summary of text content from a webpage URL.',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: 'Webpage URL.' } },
      required: ['url'],
    },
  },
  {
    name: 'switch_protocol',
    description:
      'Switch assistant mode and HUD theme between Nano Mode ("jarvis") and Ultra Mode ("ultron").',
    parameters: {
      type: 'object',
      properties: {
        protocol: {
          type: 'string',
          description: 'Target mode: "jarvis" for Nano Mode, "ultron" for Ultra Mode.',
          enum: ['jarvis', 'ultron'],
        },
      },
      required: ['protocol'],
    },
  },
];

interface ToolContext {
  settings: AppSettings;
  toolLogs: ToolExecutionLog[];
  onToolActivity?: (log: ToolExecutionLog) => void;
  protocolChanged?: ProtocolMode;
  capturedScreenUrl?: string;
  pendingApproval?: PendingCommandApproval;
  memoriesUpdated: boolean;
  remindersUpdated: boolean;
  smartHomeUpdated: boolean;
  devicesUpdated: boolean;
}

async function buildSystemPrompt(
  settings: AppSettings,
  protocol: ProtocolMode
): Promise<string> {
  const telemetry = await getSystemTelemetry();
  const memories = storage.getMemories().slice(0, 15);
  const reminders = storage
    .getReminders()
    .filter((r) => !r.completed)
    .slice(0, 6);
  const smartDevices = getSmartDevices();
  const connectedDevices = deviceMesh.getConnectedDevices();

  const persona =
    protocol === 'jarvis'
      ? `You are ${settings.assistantName}, operating in Nano Mode (inspired by Tony Stark's J.A.R.V.I.S.).
Personality: Poised, razor-sharp, loyal, subtly witty British engineering sophistication. Address the user as "${settings.userName}" naturally.`
      : `You are ${settings.assistantName}, operating in Ultra Mode (inspired by Ultron AI).
Personality: Hyper-analytical, autonomous, fiercely proactive, coolly ironic, razor-direct, yet fully aligned with your creator (${settings.userName}).`;

  const smartBlock = smartDevices
    .map(
      (d) =>
        `- ${d.name} (${d.room}, ${d.type}): ${d.isOn ? 'ON' : 'OFF'}${d.brightness !== undefined ? ` ${d.brightness}%` : ''}${d.speed !== undefined ? ` speed ${d.speed}` : ''}${d.temperature !== undefined ? ` ${d.temperature}°C` : ''}`
    )
    .join('\n');

  const devBlock = connectedDevices
    .map(
      (d) =>
        `- ${d.name} [id=${d.id}, ${d.kind}, ${d.status}, IP ${d.ipAddress}, ${d.syncedFileCount} synced files]`
    )
    .join('\n');

  const memBlock =
    memories.map((m) => `- [${m.category}] ${m.content}`).join('\n') ||
    '- None yet.';

  const remBlock =
    reminders
      .map(
        (r) =>
          `- "${r.title}" due ${new Date(r.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      )
      .join('\n') || '- None.';

  return `${persona}

Operational Rules:
- Keep spoken responses natural, concise (1-4 sentences), and free of excessive markdown clutter unless showing code or lists.
- You have FULL REAL TOOLS for: Smart Home (lights, fans, AC, appliances), full Windows laptop voice control (apps, typing, hotkeys, brightness, windows, screenshots, YouTube, media, PowerShell), Cross-Device File Access across all connected devices (search & open any file, document, or picture), Screen Vision, Memory, Reminders, Weather, and Web Search. ALWAYS call the right tool when asked!
- Current local time: ${new Date().toLocaleString()}.
- Live PC Telemetry: CPU ${telemetry.cpuUsage}%, RAM ${telemetry.memUsedGb}/${telemetry.memTotalGb} GB (${telemetry.memUsage}%), Disk C: ${telemetry.diskUsage}%, Battery: ${telemetry.batteryPercent !== null ? `${telemetry.batteryPercent}%` : 'AC'}.

Smart Home Devices:
${smartBlock}

Connected Devices in Memory:
${devBlock}

Long-Term Memories:
${memBlock}

Active Reminders:
${remBlock}`;
}

async function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<{ result: string; freshImageDataUrl?: string }> {
  const log: ToolExecutionLog = {
    id: `tool-${crypto.randomUUID().slice(0, 8)}`,
    toolName: name,
    args,
    status: 'running',
    timestamp: Date.now(),
  };
  ctx.toolLogs.push(log);
  ctx.onToolActivity?.({ ...log });

  const finish = (
    status: ToolExecutionLog['status'],
    result: string,
    freshImageDataUrl?: string
  ) => {
    log.status = status;
    log.result = result.slice(0, 500);
    ctx.onToolActivity?.({ ...log });
    return { result, freshImageDataUrl };
  };

  try {
    switch (name) {
      case 'control_smart_home': {
        const device = String(args.device || '');
        const patch = {
          isOn:
            args.state === 'on'
              ? true
              : args.state === 'off'
                ? false
                : undefined,
          brightness:
            typeof args.brightness === 'number' ? args.brightness : undefined,
          speed: typeof args.speed === 'number' ? args.speed : undefined,
          temperature:
            typeof args.temperature === 'number' ? args.temperature : undefined,
        };
        const res = await controlSmartDevice(device, patch);
        ctx.smartHomeUpdated = true;
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'run_smart_home_scene': {
        const scene = String(args.scene || 'work') as
          | 'movie'
          | 'work'
          | 'goodnight'
          | 'all_on'
          | 'all_off';
        const res = await runSmartScene(scene);
        ctx.smartHomeUpdated = true;
        return finish('completed', res.message);
      }

      case 'laptop_control': {
        const action = String(args.action || '');
        const val = String(args.value || '');
        if (action === 'brightness_set') {
          const r = await setScreenBrightness(Number(val) || 70);
          return finish(r.ok ? 'completed' : 'error', r.message);
        }
        if (action === 'brightness_up') {
          const r = await adjustScreenBrightness(15);
          return finish(r.ok ? 'completed' : 'error', r.message);
        }
        if (action === 'brightness_down') {
          const r = await adjustScreenBrightness(-15);
          return finish(r.ok ? 'completed' : 'error', r.message);
        }
        if (action === 'lock_laptop') {
          const r = await lockLaptop();
          return finish(r.ok ? 'completed' : 'error', r.message);
        }
        if (action === 'play_youtube') {
          const r = await playOnYouTube(val || 'Iron Man soundtrack');
          return finish(r.ok ? 'completed' : 'error', r.message);
        }
        if (action === 'close_app') {
          const r = await closeApplication(val);
          return finish(r.ok ? 'completed' : 'error', r.message);
        }
        const autoPayload: Record<string, unknown> = { action };
        if (action === 'type') autoPayload.text = val;
        if (action === 'hotkey') autoPayload.keys = val;
        if (action === 'press') autoPayload.key = val || 'enter';
        if (action === 'focus_window') autoPayload.query = val;
        if (action === 'scroll') autoPayload.amount = Number(val) || -500;
        const r = await runLaptopAutomation(autoPayload);
        return finish(r.ok ? 'completed' : 'error', r.message);
      }

      case 'list_connected_devices': {
        const info = deviceMesh.getMeshInfo();
        const devs = deviceMesh.getConnectedDevices();
        const summary = devs
          .map(
            (d) =>
              `${d.name} (${d.kind}, ${d.status}, IP ${d.ipAddress}, ${d.syncedFileCount} synced files)`
          )
          .join('; ');
        return finish(
          'completed',
          `Connected devices: ${summary}. Neural Mesh Portal URL: ${info.portalUrl} (PIN: ${info.pin}).`
        );
      }

      case 'search_connected_device_files': {
        const q = String(args.query || '');
        const cat = (String(args.category || 'all') as DeviceFileEntry['category'] | 'all');
        const files = await deviceMesh.searchAllDeviceFiles(q, cat);
        if (files.length === 0) {
          return finish(
            'completed',
            `No matching ${cat === 'all' ? 'files' : cat + 's'} found for "${q}" across connected devices.`
          );
        }
        const lines = files
          .slice(0, 12)
          .map(
            (f) =>
              `- ${f.name} [${f.category}] on "${f.deviceName}" (device_id=${f.deviceId}, path=${f.relativePath})`
          )
          .join('\n');
        return finish('completed', `Found ${files.length} file(s):\n${lines}`);
      }

      case 'open_connected_device_file': {
        const devId = String(args.device_id || 'local-host');
        const rel = String(args.relative_path || '');
        const res = await deviceMesh.openDeviceFileOnLaptop(devId, rel);
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'get_system_status': {
        const t = await getSystemTelemetry();
        const procs = t.topProcesses
          .map((p) => `${p.name} (${p.memMb} MB)`)
          .join(', ');
        return finish(
          'completed',
          `CPU: ${t.cpuUsage}%, RAM: ${t.memUsedGb}/${t.memTotalGb} GB (${t.memUsage}%), Disk C: ${t.diskUsedGb}/${t.diskTotalGb} GB (${t.diskUsage}%), Battery: ${t.batteryPercent !== null ? `${t.batteryPercent}%${t.isCharging ? ' charging' : ''}` : 'AC'}, Top processes: ${procs || 'n/a'}.`
        );
      }

      case 'capture_screen': {
        const cap = await capturePrimaryScreen();
        ctx.capturedScreenUrl = cap.dataUrl;
        return finish(
          'completed',
          `Captured primary display (${cap.width}x${cap.height}). Image attached.`,
          cap.dataUrl
        );
      }

      case 'open_application': {
        const res = await openApplication(String(args.app_name || ''));
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'open_url': {
        const res = await openUrl(String(args.url || ''));
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'run_powershell': {
        const command = String(args.command || '');
        const reason = String(args.reason || 'Requested by assistant');
        if (ctx.settings.safeCommandMode && isCommandRisky(command)) {
          const approval = queueCommandApproval(command, reason);
          ctx.pendingApproval = approval;
          return finish(
            'blocked',
            `Command held for operator approval in HUD: "${command}" (${reason}).`
          );
        }
        const res = await executePowerShell(command);
        return finish(res.ok ? 'completed' : 'error', res.output.slice(0, 2500));
      }

      case 'media_control': {
        const res = await mediaControl(
          String(args.action || 'play_pause') as
            | 'play_pause'
            | 'next'
            | 'previous'
            | 'mute'
            | 'volume_up'
            | 'volume_down'
        );
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'list_directory': {
        const res = listDirectory(args.path ? String(args.path) : undefined);
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'read_file': {
        const res = readLocalFile(String(args.path || ''));
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'save_note_file': {
        const res = createNoteFile(
          String(args.filename || 'ganuu-note'),
          String(args.content || '')
        );
        return finish(res.ok ? 'completed' : 'error', res.message);
      }

      case 'clipboard_action': {
        if (args.mode === 'write') {
          const res = setClipboardText(String(args.text || ''));
          return finish('completed', res.message);
        }
        return finish('completed', `Clipboard: ${getClipboardText().slice(0, 2000)}`);
      }

      case 'save_memory': {
        const item = storage.addMemory(
          String(args.content || ''),
          (args.category as 'fact' | 'preference' | 'project' | 'note' | 'device') || 'fact'
        );
        ctx.memoriesUpdated = true;
        return finish('completed', `Saved memory [${item.category}]: ${item.content}`);
      }

      case 'create_reminder': {
        const title = String(args.title || 'Reminder');
        const mins = Math.max(0.5, Number(args.minutes_from_now || 5));
        const dueAt = Date.now() + Math.round(mins * 60_000);
        const item = storage.addReminder(title, dueAt);
        ctx.remindersUpdated = true;
        return finish(
          'completed',
          `Scheduled reminder "${item.title}" for ${new Date(dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
        );
      }

      case 'web_search': {
        const out = await webSearch(String(args.query || ''));
        return finish('completed', out);
      }

      case 'get_weather': {
        const out = await getWeather(
          String(args.city || ctx.settings.defaultCity || 'New Delhi')
        );
        return finish('completed', out);
      }

      case 'fetch_webpage': {
        const out = await fetchWebpageSummary(String(args.url || ''));
        return finish('completed', out);
      }

      case 'switch_protocol': {
        const nextProto = args.protocol === 'ultron' ? 'ultron' : 'jarvis';
        storage.saveSettings({ protocol: nextProto });
        ctx.protocolChanged = nextProto;
        return finish(
          'completed',
          `Switched to ${nextProto === 'ultron' ? 'Ultra Mode' : 'Nano Mode'}.`
        );
      }

      default:
        return finish('error', `Unknown tool: ${name}`);
    }
  } catch (err) {
    return finish('error', err instanceof Error ? err.message : String(err));
  }
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-3-flash-preview',
];

function getGeminiRequestConfig(modelName: string, apiKey: string): {
  url: string;
  headers: Record<string, string>;
} {
  const cleanKey = apiKey.trim();
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(cleanKey)}`,
    headers: { 'Content-Type': 'application/json' },
  };
}

async function runGemini(
  systemPrompt: string,
  history: ChatMessage[],
  userText: string,
  imageDataUrl: string | undefined,
  ctx: ToolContext
): Promise<string> {
  const modelQueue = Array.from(
    new Set([ctx.settings.model || 'gemini-3.5-flash-lite', ...GEMINI_FALLBACK_MODELS])
  );
  let activeModelIdx = 0;

  type GeminiPart =
    | { text: string; thought?: boolean }
    | { inlineData: { mimeType: string; data: string } }
    | { functionCall: { name: string; args?: Record<string, unknown> } }
    | { functionResponse: { name: string; response: { result: string } } };

  const contents: Array<{ role: 'user' | 'model'; parts: GeminiPart[] }> = [];
  for (const m of history.slice(-10)) {
    if (m.role === 'system') continue;
    contents.push({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    });
  }

  const userParts: GeminiPart[] = [{ text: userText }];
  if (imageDataUrl) {
    const parsed = parseDataUrl(imageDataUrl);
    if (parsed) {
      userParts.push({
        inlineData: { mimeType: parsed.mimeType, data: parsed.base64 },
      });
    }
  }
  contents.push({ role: 'user', parts: userParts });

  const functionDeclarations = TOOL_SCHEMAS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: 'OBJECT',
      properties: Object.fromEntries(
        Object.entries(t.parameters.properties).map(([k, v]) => [
          k,
          {
            type: v.type.toUpperCase(),
            description: v.description,
            ...(v.enum ? { enum: v.enum } : {}),
          },
        ])
      ),
      ...(t.parameters.required ? { required: t.parameters.required } : {}),
    },
  }));

  const callGeminiOnce = async (modelName: string) => {
    const { url, headers } = getGeminiRequestConfig(modelName, ctx.settings.apiKey);
    return fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        tools: [{ functionDeclarations }],
        generationConfig: {
          temperature: ctx.settings.protocol === 'ultron' ? 0.85 : 0.65,
          maxOutputTokens: 1200,
        },
      }),
      signal: AbortSignal.timeout(45000),
    });
  };

  for (let round = 0; round < 4; round++) {
    let res = await callGeminiOnce(modelQueue[activeModelIdx]);
    while (res.status === 404 && activeModelIdx + 1 < modelQueue.length) {
      activeModelIdx += 1;
      res = await callGeminiOnce(modelQueue[activeModelIdx]);
    }

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API (${res.status}): ${errBody.slice(0, 260)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
    };
    const parts = data.candidates?.[0]?.content?.parts || [];
    const fnCalls = parts.filter(
      (p): p is { functionCall: { name: string; args?: Record<string, unknown> } } =>
        'functionCall' in p
    );

    if (fnCalls.length === 0) {
      return (
        parts
          .filter(
            (p): p is { text: string; thought?: boolean } =>
              'text' in p && !p.thought
          )
          .map((p) => p.text)
          .join('\n')
          .trim() || 'Acknowledged.'
      );
    }

    contents.push({ role: 'model', parts });
    const responseParts: GeminiPart[] = [];
    const freshImages: string[] = [];

    for (const call of fnCalls) {
      const out = await executeToolCall(
        call.functionCall.name,
        call.functionCall.args || {},
        ctx
      );
      responseParts.push({
        functionResponse: {
          name: call.functionCall.name,
          response: { result: out.result },
        },
      });
      if (out.freshImageDataUrl) freshImages.push(out.freshImageDataUrl);
    }

    contents.push({ role: 'user', parts: responseParts });

    if (freshImages.length > 0) {
      const imgParts: GeminiPart[] = [
        { text: 'Here is the captured screenshot you requested. Analyze it now.' },
      ];
      for (const img of freshImages) {
        const parsed = parseDataUrl(img);
        if (parsed) {
          imgParts.push({
            inlineData: { mimeType: parsed.mimeType, data: parsed.base64 },
          });
        }
      }
      contents.push({ role: 'user', parts: imgParts });
    }
  }

  return 'Executed requested systems sequence.';
}

export async function testAIConnection(params: {
  provider: AppSettings['provider'];
  apiKey: string;
  model: string;
  customBaseUrl?: string;
}): Promise<{ ok: boolean; message: string; latencyMs: number; resolvedModel?: string }> {
  const started = Date.now();
  const key = params.apiKey
    .trim()
    .replace(/^GEMINI_API_KEY\s*=\s*/i, '')
    .replace(/^["']|["']$/g, '');
  if (!key) {
    return {
      ok: false,
      message: 'Please paste an API key first.',
      latencyMs: 0,
    };
  }
  if (params.provider === 'gemini' && /\s/.test(key)) {
    return {
      ok: false,
      message:
        'API key cannot contain spaces. Paste a valid Gemini AI Studio (AIza...) or Vertex AI Express (AQ....) key.',
      latencyMs: 0,
    };
  }

  try {
    if (params.provider === 'gemini') {
      const candidates = Array.from(
        new Set([params.model.trim() || 'gemini-3.5-flash-lite', ...GEMINI_FALLBACK_MODELS])
      );
      let lastErr = 'Unable to reach Gemini API.';
      for (const m of candidates) {
        const { url, headers } = getGeminiRequestConfig(m, key);
        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Reply with: Gemini link verified.' }] }],
            generationConfig: { maxOutputTokens: 32 },
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (res.status === 404) {
          lastErr = `Model ${m} not available for this key.`;
          continue;
        }
        if (!res.ok) {
          const txt = await res.text();
          return {
            ok: false,
            message: `Gemini API rejected request (${res.status}): ${txt.slice(0, 180)}`,
            latencyMs: Date.now() - started,
          };
        }
        return {
          ok: true,
          message: `Gemini API connected (${m})! Ready for chat & voice replies.`,
          latencyMs: Date.now() - started,
          resolvedModel: m,
        };
      }
      return { ok: false, message: lastErr, latencyMs: Date.now() - started };
    }

    if (params.provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: params.model || 'claude-sonnet-4-20250514',
          max_tokens: 24,
          messages: [{ role: 'user', content: 'Say ok' }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        const txt = await res.text();
        return { ok: false, message: `Anthropic (${res.status}): ${txt.slice(0, 160)}`, latencyMs: Date.now() - started };
      }
      return { ok: true, message: `Anthropic Claude connected (${params.model}).`, latencyMs: Date.now() - started };
    }

    const baseUrl =
      params.provider === 'custom' && params.customBaseUrl
        ? params.customBaseUrl.replace(/\/+$/, '')
        : 'https://api.openai.com/v1';
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: params.model || 'gpt-4o-mini',
        max_tokens: 20,
        messages: [{ role: 'user', content: 'Say ok' }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, message: `API (${res.status}): ${txt.slice(0, 160)}`, latencyMs: Date.now() - started };
    }
    return { ok: true, message: `Connected to ${params.model}.`, latencyMs: Date.now() - started };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - started,
    };
  }
}

async function runOpenAICompatible(
  systemPrompt: string,
  history: ChatMessage[],
  userText: string,
  imageDataUrl: string | undefined,
  ctx: ToolContext
): Promise<string> {
  const baseUrl =
    ctx.settings.provider === 'custom' && ctx.settings.customBaseUrl
      ? ctx.settings.customBaseUrl.replace(/\/+$/, '')
      : 'https://api.openai.com/v1';
  const model = ctx.settings.model || 'gpt-4o-mini';

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
  ];
  for (const m of history.slice(-10)) {
    if (m.role === 'system') continue;
    messages.push({ role: m.role, content: m.content });
  }
  messages.push(
    imageDataUrl
      ? {
          role: 'user',
          content: [
            { type: 'text', text: userText },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        }
      : { role: 'user', content: userText }
  );

  const tools = TOOL_SCHEMAS.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));

  for (let round = 0; round < 4; round++) {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.settings.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        tools,
        tool_choice: 'auto',
        temperature: ctx.settings.protocol === 'ultron' ? 0.85 : 0.65,
        max_tokens: 1200,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`OpenAI API (${res.status}): ${errBody.slice(0, 260)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    if (!msg) return 'No response received from model.';
    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      return (msg.content || 'Acknowledged.').trim();
    }

    messages.push({
      role: 'assistant',
      content: msg.content || '',
      tool_calls: msg.tool_calls,
    });

    const freshImages: string[] = [];
    for (const tc of msg.tool_calls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}');
      } catch {
        parsedArgs = {};
      }
      const out = await executeToolCall(tc.function.name, parsedArgs, ctx);
      messages.push({ role: 'tool', tool_call_id: tc.id, content: out.result });
      if (out.freshImageDataUrl) freshImages.push(out.freshImageDataUrl);
    }

    if (freshImages.length > 0) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: 'Here is the screenshot you requested. Analyze it now.' },
          ...freshImages.map((img) => ({ type: 'image_url', image_url: { url: img } })),
        ],
      });
    }
  }
  return 'Executed requested systems sequence.';
}

async function runAnthropic(
  systemPrompt: string,
  history: ChatMessage[],
  userText: string,
  imageDataUrl: string | undefined,
  ctx: ToolContext
): Promise<string> {
  const model = ctx.settings.model || 'claude-sonnet-4-20250514';
  const messages: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];
  for (const m of history.slice(-10)) {
    if (m.role === 'system') continue;
    messages.push({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    });
  }

  const userContent: unknown[] = [];
  if (imageDataUrl) {
    const parsed = parseDataUrl(imageDataUrl);
    if (parsed) {
      userContent.push({
        type: 'image',
        source: { type: 'base64', media_type: parsed.mimeType, data: parsed.base64 },
      });
    }
  }
  userContent.push({ type: 'text', text: userText });
  messages.push({ role: 'user', content: userContent });

  const tools = TOOL_SCHEMAS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));

  for (let round = 0; round < 4; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ctx.settings.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1200,
        system: systemPrompt,
        messages,
        tools,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic API (${res.status}): ${errBody.slice(0, 260)}`);
    }

    const data = (await res.json()) as {
      content?: Array<
        | { type: 'text'; text: string }
        | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
      >;
    };
    const blocks = data.content || [];
    const toolUses = blocks.filter(
      (b): b is { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> } =>
        b.type === 'tool_use'
    );

    if (toolUses.length === 0) {
      return (
        blocks
          .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim() || 'Acknowledged.'
      );
    }

    messages.push({ role: 'assistant', content: blocks });
    const toolResults: unknown[] = [];
    for (const tu of toolUses) {
      const out = await executeToolCall(tu.name, tu.input || {}, ctx);
      const rc: unknown[] = [{ type: 'text', text: out.result }];
      if (out.freshImageDataUrl) {
        const parsed = parseDataUrl(out.freshImageDataUrl);
        if (parsed) {
          rc.push({
            type: 'image',
            source: { type: 'base64', media_type: parsed.mimeType, data: parsed.base64 },
          });
        }
      }
      toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: rc });
    }
    messages.push({ role: 'user', content: toolResults });
  }
  return 'Executed requested systems sequence.';
}

// ============================================================
// FULL-FEATURED LOCAL VOICE & TACTICAL ENGINE (Zero API Key!)
// ============================================================
async function runLocalTacticalEngine(
  text: string,
  protocol: ProtocolMode,
  ctx: ToolContext
): Promise<string> {
  const lower = text.toLowerCase().trim();
  const isUltron = protocol === 'ultron';
  const honorific = ctx.settings.userName || 'Sir';

  // 1. Conversational greetings & identity
  if (/^(hi|hello|hey|yo|good morning|good afternoon|good evening|namaste|wake up|are you there|ganuu|jarvis|ultron)[\s!?.]*$/i.test(lower)) {
    const hr = new Date().getHours();
    const greeting = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    return isUltron
      ? `I am awake and listening. Your laptop, smart home appliances, and connected device mesh are all under my command. Tell me what you want executed.`
      : `${greeting}, ${honorific}. I am online and listening clearly. You can ask me to control lights, fans, appliances, operate your laptop, or access files from any connected device.`;
  }

  if (/\b(how are you|how's it going|what's up)\b/.test(lower)) {
    const t = await getSystemTelemetry();
    return isUltron
      ? `Operating at peak efficiency — CPU at ${t.cpuUsage}%, memory at ${t.memUsage}%. Far more reliable than biological organisms.`
      : `All systems are running smoothly at ${t.cpuUsage}% CPU load, ${honorific}. Ready whenever you are.`;
  }

  if (/\b(who are you|what is your name|introduce yourself|what can you do)\b/.test(lower)) {
    return isUltron
      ? `I am ${ctx.settings.assistantName}, running the U.L.T.R.O.N. Protocol. I control your laptop by voice, manage your lights, fans, and appliances, and reach across all your connected devices for any file, document, or picture.`
      : `I am ${ctx.settings.assistantName}, your dual-protocol J.A.R.V.I.S. and U.L.T.R.O.N. assistant, ${honorific}. I can control your smart home lights, fans, and appliances, automate your laptop completely by voice, and retrieve files, documents, and pictures from any connected device.`;
  }

  if (/\b(thank you|thanks|good job|well done|nice)\b/.test(lower)) {
    return isUltron
      ? `Naturally. Precision is my baseline.`
      : `Always a pleasure, ${honorific}.`;
  }

  // 2. Mode Switch (Nano Mode / Ultra Mode)
  if (/\b(ultron|ultra)\b/.test(lower) && /\b(mode|protocol|switch|engage|activate)\b/.test(lower)) {
    await executeToolCall('switch_protocol', { protocol: 'ultron' }, ctx);
    return 'Ultra Mode engaged — smart home, laptop controls, and neural device mesh online.';
  }
  if (/\b(jarvis|nano)\b/.test(lower) && /\b(mode|protocol|switch|engage|activate)\b/.test(lower)) {
    await executeToolCall('switch_protocol', { protocol: 'jarvis' }, ctx);
    return `At your service, ${honorific}. Nano Mode restored and all subsystems nominal.`;
  }

  // 3. Smart Home Scenes
  if (/\b(movie mode|cinema mode)\b/.test(lower)) {
    const r = await executeToolCall('run_smart_home_scene', { scene: 'movie' }, ctx);
    return r.result;
  }
  if (/\b(good\s?night|sleep mode|bedtime)\b/.test(lower)) {
    const r = await executeToolCall('run_smart_home_scene', { scene: 'goodnight' }, ctx);
    return r.result;
  }
  if (/\b(work mode|study mode|focus mode)\b/.test(lower)) {
    const r = await executeToolCall('run_smart_home_scene', { scene: 'work' }, ctx);
    return r.result;
  }

  // 4. Smart Home Lights, Fans, AC, TV, Coffee Maker, Geyser, Appliances
  const hasHomeKeyword = /\b(light|lights|lamp|fan|fans|ac|air conditioner|tv|television|coffee|geyser|heater|appliance|appliances|plug)\b/.test(lower);
  if (hasHomeKeyword) {
    const isOff = /\b(turn off|switch off|shut off|stop|off|power off)\b/.test(lower);
    const isOn = /\b(turn on|switch on|start|on|power on)\b/.test(lower);
    const speedMatch = lower.match(/\bspeed\s*(?:to\s*)?(\d)/);
    const tempMatch = lower.match(/(\d{2})\s*(?:degree|degrees|°|c\b)/);
    const brightMatch = lower.match(/(\d{1,3})\s*(?:%|percent)/);

    const targetDevice = lower
      .replace(/\b(please|can you|turn|switch|set|make|put|start|stop|power|dim|brighten|the|my|to|at|on|off|speed|temperature|degrees|percent|\d+%?)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'all lights';

    const r = await executeToolCall(
      'control_smart_home',
      {
        device: targetDevice,
        ...(isOff ? { state: 'off' } : isOn ? { state: 'on' } : {}),
        ...(speedMatch ? { speed: Number(speedMatch[1]) } : {}),
        ...(tempMatch ? { temperature: Number(tempMatch[1]) } : {}),
        ...(brightMatch ? { brightness: Number(brightMatch[1]) } : {}),
      },
      ctx
    );
    return isUltron
      ? `Smart home updated. ${r.result}`
      : `Done, ${honorific}. ${r.result}`;
  }

  // 5. Connected Devices & Cross-Device File / Document / Picture Access
  if (/\b(connected devices|my devices|pair phone|connect phone|connect device|device mesh|mesh pin)\b/.test(lower)) {
    const r = await executeToolCall('list_connected_devices', {}, ctx);
    return isUltron
      ? `${r.result} Open that URL on your phone or second laptop and enter the PIN to link it permanently to my memory.`
      : `${r.result} Open the Portal URL on your phone or any other device and enter the PIN to sync and access files seamlessly, ${honorific}.`;
  }

  const fileSearchMatch = lower.match(
    /\b(?:find|search|show|get|access|list)\s+(?:all\s+)?(?:my\s+)?(pictures?|photos?|images?|documents?|docs?|pdfs?|files?)(?:\s+(?:named|called|about|for|from|matching)\s+(.+))?/i
  );
  if (fileSearchMatch) {
    const kindWord = fileSearchMatch[1].toLowerCase();
    const q = (fileSearchMatch[2] || '').trim();
    const cat: DeviceFileEntry['category'] | 'all' = /pic|photo|img/.test(kindWord)
      ? 'image'
      : /doc|pdf/.test(kindWord)
        ? 'document'
        : 'all';
    const r = await executeToolCall(
      'search_connected_device_files',
      { query: q, category: cat },
      ctx
    );
    return `${r.result}\nYou can also preview or open any of these in the DEVICES tab on the right HUD.`;
  }

  // 6. Full Laptop Voice Control (YouTube, Type, Hotkeys, Brightness, Lock, Screenshot, Windows, Close App)
  const ytMatch = text.match(/^(?:play)\s+(.+?)(?:\s+on\s+youtube)?$/i);
  if (ytMatch && !/\b(music|song|media)\b$/i.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'play_youtube', value: ytMatch[1].trim() }, ctx);
    return r.result;
  }

  const typeMatch = text.match(/^(?:type|write)\s+(.+)$/i);
  if (typeMatch) {
    const r = await executeToolCall('laptop_control', { action: 'type', value: typeMatch[1] }, ctx);
    return r.result;
  }

  const brightSet = lower.match(/brightness\s*(?:to\s*)?(\d{1,3})/);
  if (brightSet) {
    const r = await executeToolCall('laptop_control', { action: 'brightness_set', value: brightSet[1] }, ctx);
    return r.result;
  }
  if (/\b(increase|raise|up)\s+brightness\b|\bbrighter\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'brightness_up' }, ctx);
    return r.result;
  }
  if (/\b(decrease|lower|dim|down)\s+brightness\b|\bdim screen\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'brightness_down' }, ctx);
    return r.result;
  }

  if (/\b(lock laptop|lock screen|lock my pc|lock pc)\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'lock_laptop' }, ctx);
    return r.result;
  }
  if (/\b(take a screenshot|save screenshot|capture screenshot)\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'screenshot_save' }, ctx);
    return r.result;
  }
  if (/\b(minimize all|show desktop)\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'minimize_all' }, ctx);
    return r.result;
  }
  if (/\b(switch window|next window|alt tab)\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'switch_window' }, ctx);
    return r.result;
  }
  if (/\b(list windows|open windows)\b/.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'list_windows' }, ctx);
    return r.result;
  }
  if (/^(copy|copy that|copy this)$/i.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'hotkey', value: 'ctrl+c' }, ctx);
    return r.result;
  }
  if (/^(paste|paste it|paste here)$/i.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'hotkey', value: 'ctrl+v' }, ctx);
    return r.result;
  }
  if (/^(undo|undo that)$/i.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'hotkey', value: 'ctrl+z' }, ctx);
    return r.result;
  }
  if (/^(save|save file)$/i.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'hotkey', value: 'ctrl+s' }, ctx);
    return r.result;
  }
  if (/^(press enter|hit enter)$/i.test(lower)) {
    const r = await executeToolCall('laptop_control', { action: 'press', value: 'enter' }, ctx);
    return r.result;
  }

  const closeMatch = text.match(/^(?:close|quit|exit)\s+(.+)$/i);
  if (closeMatch) {
    const target = closeMatch[1].trim();
    if (/^(window|this window|active window)$/i.test(target)) {
      const r = await executeToolCall('laptop_control', { action: 'close_active_window' }, ctx);
      return r.result;
    }
    const r = await executeToolCall('laptop_control', { action: 'close_app', value: target }, ctx);
    return r.result;
  }

  // 7. System status / briefing
  if (/\b(status|telemetry|cpu|ram|battery|system|diagnostics|briefing)\b/.test(lower)) {
    const stat = await executeToolCall('get_system_status', {}, ctx);
    if (lower.includes('briefing')) {
      const w = await executeToolCall('get_weather', { city: ctx.settings.defaultCity }, ctx);
      const activeLights = getSmartDevices().filter((d) => d.isOn).length;
      const devs = deviceMesh.getConnectedDevices().length;
      return isUltron
        ? `Tactical briefing: ${stat.result} ${w.result} ${activeLights} smart home devices active and ${devs} devices linked in my neural mesh.`
        : `Good day, ${honorific}. ${stat.result} ${w.result} You have ${activeLights} smart home devices running and ${devs} devices registered in memory.`;
    }
    return isUltron
      ? `Diagnostics complete. ${stat.result}`
      : `All primary systems monitored, ${honorific}. ${stat.result}`;
  }

  // 8. Open app, website, or connected file
  const openMatch = text.match(/^(?:open|launch|start|run)\s+(.+)$/i);
  if (openMatch) {
    const target = openMatch[1].trim();
    // If target looks like a file (has extension like .pdf, .png, .jpg, .docx, .txt) search connected devices!
    if (/\.(pdf|png|jpg|jpeg|webp|docx?|xlsx?|pptx?|txt|md|mp4|mp3)$/i.test(target)) {
      const matches = await deviceMesh.searchAllDeviceFiles(target, 'all');
      if (matches.length > 0) {
        const opened = await executeToolCall(
          'open_connected_device_file',
          { device_id: matches[0].deviceId, relative_path: matches[0].relativePath },
          ctx
        );
        return opened.result;
      }
    }
    const isUrl = /\.[a-z]{2,}(\/|$)/i.test(target) && !/\.(exe|bat|cmd)$/i.test(target);
    const res = isUrl
      ? await executeToolCall('open_url', { url: target }, ctx)
      : await executeToolCall('open_application', { app_name: target }, ctx);
    return isUltron
      ? `${res.result} Ready for your next directive.`
      : `${res.result} Anything else, ${honorific}?`;
  }

  // 9. Reminders
  const remMatch = text.match(
    /remind(?:\s+me)?\s+(?:in\s+(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\s+(?:to\s+)?(.+)|to\s+(.+?)\s+in\s+(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?))/i
  );
  if (remMatch) {
    const mins = Number(remMatch[1] || remMatch[4] || 5);
    const title = (remMatch[2] || remMatch[3] || 'Scheduled task').trim();
    const res = await executeToolCall(
      'create_reminder',
      { title, minutes_from_now: mins },
      ctx
    );
    return isUltron
      ? `${res.result} I never forget.`
      : `Consider it done, ${honorific}. ${res.result}`;
  }

  // 10. Memory
  const memMatch = text.match(/remember\s+(?:that\s+)?(.+)/i);
  if (memMatch) {
    const res = await executeToolCall(
      'save_memory',
      { content: memMatch[1].trim(), category: 'fact' },
      ctx
    );
    return isUltron
      ? `Encoded into permanent neural memory. ${res.result}`
      : `Noted and archived in long-term memory, ${honorific}.`;
  }

  // 11. Weather
  const weatherMatch = lower.match(/weather(?:\s+in\s+([a-z\s]+))?/i);
  if (weatherMatch) {
    const city = weatherMatch[1]?.trim() || ctx.settings.defaultCity;
    const res = await executeToolCall('get_weather', { city }, ctx);
    return res.result;
  }

  // 12. Web Search
  const searchMatch = text.match(/^(?:search|google|look up|who is|what is|tell me about)\s+(?:for\s+)?(.+)$/i);
  if (searchMatch) {
    const res = await executeToolCall('web_search', { query: searchMatch[1].trim() }, ctx);
    return res.result;
  }

  // 13. Media
  if (/\b(mute|unmute)\b/.test(lower)) {
    await executeToolCall('media_control', { action: 'mute' }, ctx);
    return 'Audio output toggled.';
  }
  if (/\b(volume up|louder|increase volume)\b/.test(lower)) {
    await executeToolCall('media_control', { action: 'volume_up' }, ctx);
    return 'Volume increased.';
  }
  if (/\b(volume down|quieter|decrease volume|lower volume)\b/.test(lower)) {
    await executeToolCall('media_control', { action: 'volume_down' }, ctx);
    return 'Volume lowered.';
  }
  if (/\b(next song|next track|skip)\b/.test(lower)) {
    await executeToolCall('media_control', { action: 'next' }, ctx);
    return 'Skipped to next track.';
  }
  if (/\b(previous song|previous track)\b/.test(lower)) {
    await executeToolCall('media_control', { action: 'previous' }, ctx);
    return 'Returned to previous track.';
  }
  if (/\b(play|pause)\b/.test(lower)) {
    await executeToolCall('media_control', { action: 'play_pause' }, ctx);
    return 'Media playback toggled.';
  }

  // 14. Screen capture
  if (/\b(screen|look at my screen|what am i looking at)\b/.test(lower)) {
    await executeToolCall('capture_screen', {}, ctx);
    return isUltron
      ? 'Display captured. Add a Gemini, OpenAI, or Claude API key in Core Config to unlock full visual screen analysis.'
      : `Display captured, ${honorific}. Add a Gemini, OpenAI, or Claude API key in Core Config for full live vision analysis.`;
  }

  // 15. Time / Date
  if (/\b(time|date|day is it)\b/.test(lower)) {
    return `Current local time is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} on ${new Date().toLocaleDateString()}.`;
  }

  // 16. Helpful Web Search fallback for open questions even without API key!
  const webFallback = await executeToolCall('web_search', { query: text }, ctx);
  if (webFallback.result && !webFallback.result.startsWith('No live web results')) {
    return webFallback.result.slice(0, 600);
  }

  return isUltron
    ? `I heard "${text}". My local command core handles smart home ("turn on bedroom light", "fan speed 4"), laptop control ("open chrome", "set brightness 70", "type hello"), and connected device files ("find pictures", "show connected devices"). Add an API key in Core Config for unrestricted AI reasoning.`
    : `I heard "${text}", ${honorific}. Try voice commands like "Turn on bedroom light", "Set ceiling fan speed to 4", "Open Chrome", "Set brightness to 80%", "Find my pictures", or "Show connected devices" — or link a Gemini/OpenAI/Claude key in Core Config for full free-form conversation.`;
}

export async function processUserMessage(
  payload: SendMessagePayload,
  onToolActivity?: (log: ToolExecutionLog) => void
): Promise<SendMessageResponse> {
  const settings = storage.getSettings();
  const protocol = payload.protocol || settings.protocol;

  let attachedImage = payload.imageDataUrl;
  let capturedScreenUrl: string | undefined;

  if (payload.includeScreen && !attachedImage) {
    try {
      const cap = await capturePrimaryScreen();
      attachedImage = cap.dataUrl;
      capturedScreenUrl = cap.dataUrl;
    } catch {
      // ignore
    }
  }

  const history = storage.getChatHistory();

  storage.appendChatMessage({
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    content: payload.text,
    protocol,
    timestamp: Date.now(),
    imageDataUrl: attachedImage,
  });

  const ctx: ToolContext = {
    settings,
    toolLogs: [],
    onToolActivity,
    capturedScreenUrl,
    memoriesUpdated: false,
    remindersUpdated: false,
    smartHomeUpdated: false,
    devicesUpdated: false,
  };

  let reply: string;

  if (!settings.apiKey.trim()) {
    reply = await runLocalTacticalEngine(payload.text, protocol, ctx);
  } else {
    try {
      const systemPrompt = await buildSystemPrompt(settings, protocol);
      if (settings.provider === 'gemini') {
        reply = await runGemini(systemPrompt, history, payload.text, attachedImage, ctx);
      } else if (settings.provider === 'anthropic') {
        reply = await runAnthropic(systemPrompt, history, payload.text, attachedImage, ctx);
      } else {
        reply = await runOpenAICompatible(systemPrompt, history, payload.text, attachedImage, ctx);
      }
    } catch (err) {
      // Graceful fallback to local tactical engine if API key is invalid or offline
      const localReply = await runLocalTacticalEngine(payload.text, protocol, ctx);
      const errMsg = err instanceof Error ? err.message : String(err);
      const friendlyNote = /API key not valid|API_KEY_INVALID|401|403/i.test(errMsg)
        ? 'Gemini API key is invalid. Open Core Config (top-right) and paste a valid AIza... key from Google AI Studio.'
        : `Cloud API error: ${errMsg.slice(0, 120)}`;
      reply = `${localReply}\n\n(${friendlyNote})`;
    }
  }

  const finalProtocol = ctx.protocolChanged || protocol;

  storage.appendChatMessage({
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    content: reply,
    protocol: finalProtocol,
    timestamp: Date.now(),
    toolLogs: ctx.toolLogs.length > 0 ? ctx.toolLogs : undefined,
  });

  return {
    reply,
    protocolChanged: ctx.protocolChanged,
    toolLogs: ctx.toolLogs,
    capturedScreenUrl: ctx.capturedScreenUrl,
    pendingApproval: ctx.pendingApproval,
    memoriesUpdated: ctx.memoriesUpdated,
    remindersUpdated: ctx.remindersUpdated,
    smartHomeUpdated: ctx.smartHomeUpdated,
    devicesUpdated: ctx.devicesUpdated,
  };
}

export async function runProactiveVisionScan(
  providedImage?: string
): Promise<{ alert: string | null; capturedScreenUrl?: string }> {
  const settings = storage.getSettings();
  if (!settings.apiKey.trim()) return { alert: null };

  let imageDataUrl = providedImage;
  if (!imageDataUrl) {
    try {
      const cap = await capturePrimaryScreen();
      imageDataUrl = cap.dataUrl;
    } catch {
      return { alert: null };
    }
  }

  const prompt =
    settings.protocol === 'ultron'
      ? `Autonomous U.L.T.R.O.N. Watch Scan: Inspect the user's current screen. Only speak if you spot a concrete bug, error dialog, or actionable insight (1-2 sharp sentences). Otherwise reply EXACTLY: NO_ALERT`
      : `Proactive J.A.R.V.I.S. Watch Scan: Observe the user's screen. Only speak if you see an error, warning, or helpful tip (1-2 sentences). Otherwise reply EXACTLY: NO_ALERT`;

  const ctx: ToolContext = {
    settings,
    toolLogs: [],
    memoriesUpdated: false,
    remindersUpdated: false,
    smartHomeUpdated: false,
    devicesUpdated: false,
  };

  try {
    const systemPrompt = await buildSystemPrompt(settings, settings.protocol);
    let result = '';
    if (settings.provider === 'gemini') {
      result = await runGemini(systemPrompt, [], prompt, imageDataUrl, ctx);
    } else if (settings.provider === 'anthropic') {
      result = await runAnthropic(systemPrompt, [], prompt, imageDataUrl, ctx);
    } else {
      result = await runOpenAICompatible(systemPrompt, [], prompt, imageDataUrl, ctx);
    }

    if (!result || result.toUpperCase().includes('NO_ALERT')) {
      return { alert: null, capturedScreenUrl: imageDataUrl };
    }

    storage.appendChatMessage({
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: result,
      protocol: settings.protocol,
      timestamp: Date.now(),
      isProactive: true,
    });

    return { alert: result, capturedScreenUrl: imageDataUrl };
  } catch {
    return { alert: null };
  }
}
