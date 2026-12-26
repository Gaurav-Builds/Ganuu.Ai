import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Eraser,
  Maximize2,
  Mic,
  MicOff,
  Minus,
  Pin,
  Radio,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AssistantState,
  ChatMessage,
  ConnectedDevice,
  DeviceMeshInfo,
  MemoryItem,
  PendingCommandApproval,
  ProtocolMode,
  ReminderItem,
  SmartDevice,
  SystemTelemetry,
  ToolExecutionLog,
} from '../shared/types';
import { NeuralCoreCanvas } from './components/NeuralCoreCanvas';
import { TelemetryPanel } from './components/TelemetryPanel';
import { IntelPanel } from './components/IntelPanel';
import { SettingsModal } from './components/SettingsModal';
import { useVoiceEngine } from './hooks/useVoiceEngine';

const FALLBACK_SETTINGS: AppSettings = {
  assistantName: 'Ganuu.Ai',
  userName: 'Sir',
  protocol: 'jarvis',
  provider: 'gemini',
  apiKey: '',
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
  meshPin: '000000',
  deviceName: 'Primary Laptop',
};

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [protocol, setProtocol] = useState<ProtocolMode>('jarvis');
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [smartDevices, setSmartDevices] = useState<SmartDevice[]>([]);
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDevice[]>([]);
  const [meshInfo, setMeshInfo] = useState<DeviceMeshInfo | null>(null);
  const [toolLogs, setToolLogs] = useState<ToolExecutionLog[]>([]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [lastScreenUrl, setLastScreenUrl] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] =
    useState<PendingCommandApproval | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExecutingTool, setIsExecutingTool] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  const greetedRef = useRef(false);
  const bootGreetTimerRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const sendMessageRef = useRef<
    (
      text: string,
      opts?: {
        imageDataUrl?: string;
        includeScreen?: boolean;
        forceProtocol?: ProtocolMode;
      }
    ) => Promise<void>
  >(async () => {});

  const voice = useVoiceEngine({
    settings,
    protocol,
    onCommandTranscript: (transcript, forcedProtocol) => {
      void sendMessageRef.current(transcript, { forceProtocol: forcedProtocol });
    },
  });

  // Boot load
  useEffect(() => {
    const api = window.ganuu;
    if (!api) return;

    void Promise.all([
      api.getSettings(),
      api.getChatHistory(),
      api.getMemories(),
      api.getReminders(),
      api.getTelemetry(),
      api.getSmartDevices(),
      api.getConnectedDevices(),
      api.getMeshInfo(),
    ]).then(([s, hist, mems, rems, tel, homeDevs, connDevs, mInfo]) => {
      setSettings(s);
      setProtocol(s.protocol);
      setMemories(mems);
      setReminders(rems);
      setTelemetry(tel);
      setSmartDevices(homeDevs);
      setConnectedDevices(connDevs);
      setMeshInfo(mInfo);

      const bootGreeting =
        s.protocol === 'ultron'
          ? `Ultra Mode online. Smart home, laptop voice control, and device mesh ready.`
          : `Nano Mode online, ${s.userName}. I am ${s.assistantName}. Click the core or press Alt plus Space to speak.`;

      setMessages(
        hist.length > 0
          ? hist
          : [
              {
                id: 'welcome-1',
                role: 'assistant',
                protocol: s.protocol,
                timestamp: Date.now(),
                content: bootGreeting,
              },
            ]
      );

      if (!greetedRef.current && s.voiceEnabled) {
        greetedRef.current = true;
        bootGreetTimerRef.current = window.setTimeout(() => {
          bootGreetTimerRef.current = null;
          voice.speak(bootGreeting, s.protocol);
        }, 550);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Telemetry & clock ticker
  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setClock(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);

    const telTimer = window.setInterval(() => {
      void window.ganuu?.getTelemetry().then(setTelemetry);
    }, 2200);

    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(telTimer);
    };
  }, []);

  // IPC Events from Electron Main
  useEffect(() => {
    const api = window.ganuu;
    if (!api) return;

    const unsubTool = api.onToolActivity((log) => {
      setIsExecutingTool(log.status === 'running');
      setToolLogs((prev) => {
        const idx = prev.findIndex((p) => p.id === log.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = log;
          return copy;
        }
        return [log, ...prev].slice(0, 40);
      });
    });

    const unsubRem = api.onReminderDue((rem) => {
      const alertText = `Reminder alert: ${rem.title}`;
      setMessages((prev) => [
        ...prev,
        {
          id: `rem-alert-${rem.id}`,
          role: 'assistant',
          protocol,
          content: alertText,
          timestamp: Date.now(),
          isProactive: true,
        },
      ]);
      voice.speak(alertText);
      void api.getReminders().then(setReminders);
    });

    const unsubHotkey = api.onGlobalHotkey((action) => {
      if (action === 'toggle-voice') {
        voice.toggleVoiceCommand();
      } else if (action === 'toggle-protocol') {
        const next: ProtocolMode = protocol === 'jarvis' ? 'ultron' : 'jarvis';
        void handleProtocolSwitch(next);
      }
    });

    const unsubDevs = api.onDevicesChanged((devs) => {
      setConnectedDevices(devs);
      void api.getMemories().then(setMemories);
    });

    const unsubRemote = api.onRemoteCommand((text) => {
      void sendMessageRef.current(text);
    });

    return () => {
      unsubTool();
      unsubRem();
      unsubHotkey();
      unsubDevs();
      unsubRemote();
    };
  }, [protocol, voice]);

  // Autonomous Ultron Screen Watch Loop
  useEffect(() => {
    if (!settings.proactiveWatchEnabled || !settings.apiKey.trim()) return;
    const intervalMs = Math.max(15, settings.proactiveIntervalSec) * 1000;

    const timer = window.setInterval(() => {
      if (isProcessing) return;
      void window.ganuu?.runProactiveScan().then((res) => {
        if (res.capturedScreenUrl) setLastScreenUrl(res.capturedScreenUrl);
        if (res.alert) {
          setMessages((prev) => [
            ...prev,
            {
              id: `proactive-${Date.now()}`,
              role: 'assistant',
              protocol,
              content: res.alert!,
              timestamp: Date.now(),
              isProactive: true,
            },
          ]);
          voice.speak(res.alert);
        }
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [
    isProcessing,
    protocol,
    settings.apiKey,
    settings.proactiveIntervalSec,
    settings.proactiveWatchEnabled,
    voice,
  ]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingApproval]);

  const handleProtocolSwitch = async (next: ProtocolMode) => {
    if (next === protocol) return;
    if (bootGreetTimerRef.current) {
      window.clearTimeout(bootGreetTimerRef.current);
      bootGreetTimerRef.current = null;
    }
    // Immediately silence & cancel any active or pending speech from the previous mode
    voice.stopSpeaking();
    setProtocol(next);
    const updated = await window.ganuu?.saveSettings({ protocol: next });
    if (updated) setSettings(updated);
    const line =
      next === 'ultron'
        ? 'Ultra Mode engaged. Autonomous systems ready.'
        : `Nano Mode active, ${settings.userName}.`;
    voice.speak(line, next);
  };

  const sendMessage = useCallback(
    async (
      rawText: string,
      opts?: {
        imageDataUrl?: string;
        includeScreen?: boolean;
        forceProtocol?: ProtocolMode;
      }
    ) => {
      const text = rawText.trim();
      if (!text || isProcessing) return;

      if (!window.ganuu) {
        setMessages((prev) => [
          ...prev,
          {
            id: `no-ipc-${Date.now()}`,
            role: 'assistant',
            protocol,
            timestamp: Date.now(),
            content:
              'Please run GANUU AI as the desktop app using "npm start" or "npm run dev" (Electron bridge not detected in plain browser tab).',
          },
        ]);
        return;
      }

      if (bootGreetTimerRef.current) {
        window.clearTimeout(bootGreetTimerRef.current);
        bootGreetTimerRef.current = null;
      }
      voice.stopSpeaking();

      const activeProto = opts?.forceProtocol || protocol;
      if (opts?.forceProtocol && opts.forceProtocol !== protocol) {
        setProtocol(opts.forceProtocol);
        void window.ganuu.saveSettings({ protocol: opts.forceProtocol });
      }

      const img = opts?.imageDataUrl || attachedImage || undefined;
      setInput('');
      setAttachedImage(null);
      setIsProcessing(true);

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: text,
        protocol: activeProto,
        timestamp: Date.now(),
        imageDataUrl: img,
      };
      setMessages((prev) => [...prev, userMsg]);

      try {
        const res = await window.ganuu.sendMessage({
          text,
          imageDataUrl: img,
          includeScreen: opts?.includeScreen,
          protocol: activeProto,
        });

        const nextProto = res.protocolChanged || activeProto;
        if (res.protocolChanged) {
          setProtocol(res.protocolChanged);
          setSettings(await window.ganuu.getSettings());
        }
        if (res.capturedScreenUrl) setLastScreenUrl(res.capturedScreenUrl);
        if (res.pendingApproval) setPendingApproval(res.pendingApproval);
        if (res.memoriesUpdated) {
          void window.ganuu.getMemories().then(setMemories);
        }
        if (res.remindersUpdated) {
          void window.ganuu.getReminders().then(setReminders);
        }
        if (res.smartHomeUpdated) {
          void window.ganuu.getSmartDevices().then(setSmartDevices);
        }
        if (res.devicesUpdated) {
          void window.ganuu.getConnectedDevices().then(setConnectedDevices);
        }

        const assistantMsg: ChatMessage = {
          id: `asst-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          protocol: nextProto,
          timestamp: Date.now(),
          toolLogs: res.toolLogs.length > 0 ? res.toolLogs : undefined,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        voice.speak(res.reply, nextProto);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            protocol: activeProto,
            content: `Core fault: ${err instanceof Error ? err.message : String(err)}`,
            timestamp: Date.now(),
          },
        ]);
      } finally {
        setIsProcessing(false);
        setIsExecutingTool(false);
      }
    },
    [attachedImage, isProcessing, protocol, voice]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const handleCaptureScreen = async () => {
    try {
      const cap = await window.ganuu.captureScreen();
      setLastScreenUrl(cap.dataUrl);
      setAttachedImage(cap.dataUrl);
    } catch {
      // Ignore
    }
  };

  const handleApproval = async (approved: boolean) => {
    if (!pendingApproval) return;
    const req = pendingApproval;
    setPendingApproval(null);
    const res = await window.ganuu.approveCommand(req.id, approved);
    setMessages((prev) => [
      ...prev,
      {
        id: `cmd-res-${Date.now()}`,
        role: 'assistant',
        protocol,
        timestamp: Date.now(),
        content: approved
          ? `Approved command executed:\n${res.output}`
          : `Command aborted by operator: ${req.command}`,
      },
    ]);
  };

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await window.ganuu.saveSettings(partial);
    setSettings(updated);
    setProtocol(updated.protocol);
  };

  const handleQuickAction = async (action: string, payload?: string) => {
    const res = await window.ganuu.quickAction(action, payload);
    setToolLogs((prev) => [
      {
        id: `qa-${Date.now()}`,
        toolName: `${action}:${payload || ''}`,
        args: {},
        status: res.ok ? 'completed' : 'error',
        result: res.message,
        timestamp: Date.now(),
      },
      ...prev,
    ]);
  };

  const assistantState: AssistantState = voice.isListening
    ? 'listening'
    : isExecutingTool
      ? 'executing'
      : isProcessing
        ? 'thinking'
        : voice.isSpeaking
          ? 'speaking'
          : settings.proactiveWatchEnabled
            ? 'watching'
            : 'idle';

  return (
    <div className="hud-shell" data-protocol={protocol}>
      <header className="hud-titlebar">
        <div className="brand-cluster">
          <span className="brand-pulse" />
          <div>
            <div className="brand-title font-hud">
              {settings.assistantName}
            </div>
            <div className="brand-sub">
              {protocol === 'jarvis' ? 'NANO MODE' : 'ULTRA MODE'} ·{' '}
              {settings.apiKey
                ? `${settings.provider.toUpperCase()} · ${settings.model}`
                : `VOICE + SMART HOME + MESH · PIN ${meshInfo?.pin || '----'}`}
            </div>
          </div>
        </div>

        <div className="protocol-switch no-drag">
          <button
            className={`protocol-btn ${protocol === 'jarvis' ? 'active-jarvis' : ''}`}
            onClick={() => void handleProtocolSwitch('jarvis')}
          >
            Nano Mode
          </button>
          <button
            className={`protocol-btn ${protocol === 'ultron' ? 'active-ultron' : ''}`}
            onClick={() => void handleProtocolSwitch('ultron')}
          >
            Ultra Mode
          </button>
        </div>

        <div className="window-controls no-drag">
          <button
            className="status-pill"
            style={{
              cursor: 'pointer',
              marginRight: 6,
              borderColor: settings.apiKey ? 'var(--success)' : 'var(--secondary)',
              color: settings.apiKey ? 'var(--success)' : 'var(--secondary)',
              background: settings.apiKey
                ? 'rgba(0, 245, 160, 0.12)'
                : 'var(--secondary-soft)',
            }}
            title={
              settings.apiKey
                ? `Connected: ${settings.provider.toUpperCase()} (${settings.model}) — click to configure`
                : 'Click to configure & test your Google Gemini API key'
            }
            onClick={() => setShowSettings(true)}
          >
            <Sparkles size={11} />
            {settings.apiKey
              ? `${settings.provider.toUpperCase()} LIVE`
              : 'LINK GEMINI API'}
          </button>

          <span
            className="font-mono"
            style={{ fontSize: 12, color: 'var(--accent)', marginRight: 8 }}
          >
            {clock}
          </span>

          <button
            className={`hud-icon-btn ${settings.voiceEnabled ? 'active' : ''}`}
            title={settings.voiceEnabled ? 'Mute Voice Output' : 'Enable Voice Output'}
            onClick={() => {
              if (voice.isSpeaking) voice.stopSpeaking();
              void handleSaveSettings({ voiceEnabled: !settings.voiceEnabled });
            }}
          >
            {settings.voiceEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          <button
            className={`hud-icon-btn ${alwaysOnTop ? 'active' : ''}`}
            title="Pin HUD Always on Top"
            onClick={() => {
              const next = !alwaysOnTop;
              setAlwaysOnTop(next);
              void window.ganuu?.setAlwaysOnTop(next);
            }}
          >
            <Pin size={14} />
          </button>

          <button
            className="hud-icon-btn"
            title="Core Config (API Keys, Voice, Home Assistant)"
            onClick={() => setShowSettings(true)}
          >
            <Settings size={15} />
          </button>

          <button
            className="hud-icon-btn"
            title="Minimize"
            onClick={() => void window.ganuu?.minimizeWindow()}
          >
            <Minus size={15} />
          </button>
          <button
            className="hud-icon-btn"
            title="Maximize"
            onClick={() => void window.ganuu?.maximizeWindow()}
          >
            <Maximize2 size={13} />
          </button>
          <button
            className="hud-icon-btn close"
            title="Close"
            onClick={() => void window.ganuu?.closeWindow()}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <main className="hud-workspace">
        <TelemetryPanel
          telemetry={telemetry}
          onQuickAction={(a, p) => void handleQuickAction(a, p)}
          onRunPrompt={(prompt) => void sendMessage(prompt)}
        />

        <section className="center-column">
          <div className="core-stage">
            <div className="core-meta-left">
              <span className="status-pill">
                <Sparkles size={11} />
                {assistantState.toUpperCase()}
              </span>
              <span className="font-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                TALK: CLICK CORE / ALT+SPACE
              </span>
            </div>

            <div className="core-meta-right">
              <span
                className="status-pill"
                style={{
                  borderColor: voice.isWakeListening
                    ? 'var(--success)'
                    : 'var(--accent-border)',
                  color: voice.isWakeListening
                    ? 'var(--success)'
                    : 'var(--text-secondary)',
                }}
              >
                <Radio size={11} />
                {voice.isWakeListening ? 'WAKE ARMED' : 'WAKE STANDBY'}
              </span>
              {voice.isSpeaking && (
                <button
                  className="hud-btn danger"
                  style={{ padding: '2px 8px', fontSize: 9.5 }}
                  onClick={voice.stopSpeaking}
                >
                  Stop Voice
                </button>
              )}
            </div>

            <NeuralCoreCanvas
              protocol={protocol}
              state={assistantState}
              energy={voice.audioEnergy}
              onClick={voice.toggleVoiceCommand}
            />

            <div className="live-transcript font-mono">
              {voice.interimText
                ? voice.interimText
                : voice.isListening
                  ? 'Listening to microphone... speak your command'
                  : isExecutingTool
                    ? 'Executing tactical command...'
                    : isProcessing
                      ? 'Synthesizing neural response...'
                      : 'Click core to talk · Control lights, fans, laptop & connected devices'}
            </div>
          </div>

          <div className="hud-panel chat-panel">
            <div className="hud-panel-header">
              <span className="hud-panel-title">Voice &amp; Command Link</span>
              <button
                className="hud-icon-btn"
                style={{ width: 26, height: 26 }}
                title="Clear chat history"
                onClick={() => {
                  void window.ganuu?.clearChatHistory();
                  setMessages([]);
                }}
              >
                <Eraser size={13} />
              </button>
            </div>

            <div className="chat-messages">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`msg-row ${m.role} ${m.isProactive ? 'proactive' : ''}`}
                >
                  <div className="msg-meta font-mono">
                    <span>
                      {m.role === 'user'
                        ? settings.userName.toUpperCase()
                        : `${settings.assistantName} [${(m.protocol || protocol) === 'jarvis' ? 'NANO MODE' : 'ULTRA MODE'}]`}
                    </span>
                    {m.isProactive && (
                      <span style={{ color: 'var(--secondary)' }}>· PROACTIVE</span>
                    )}
                    <span>
                      {new Date(m.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {m.imageDataUrl && (
                    <img src={m.imageDataUrl} alt="Visual frame" className="msg-img" />
                  )}

                  {m.toolLogs && m.toolLogs.length > 0 && (
                    <div className="tool-pills">
                      {m.toolLogs.map((tl) => (
                        <span
                          key={tl.id}
                          className={`tool-pill ${tl.status === 'blocked' ? 'blocked' : ''}`}
                        >
                          ⚡ {tl.toolName} ({tl.status})
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="msg-bubble">{m.content}</div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {pendingApproval && (
              <div className="approval-banner">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                    color: 'var(--secondary)',
                    fontWeight: 600,
                  }}
                >
                  <ShieldAlert size={16} />
                  COMMAND APPROVAL REQUIRED — {pendingApproval.reason}
                </div>
                <div className="approval-code">{pendingApproval.command}</div>
                <div className="approval-actions">
                  <button
                    className="hud-btn"
                    onClick={() => void handleApproval(true)}
                  >
                    <Check size={13} /> Authorize Execution
                  </button>
                  <button
                    className="hud-btn danger"
                    onClick={() => void handleApproval(false)}
                  >
                    <AlertTriangle size={13} /> Deny
                  </button>
                </div>
              </div>
            )}

            <form
              className="input-dock"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
            >
              {attachedImage && (
                <div className="attachment-bar">
                  <img
                    src={attachedImage}
                    alt="Attached frame"
                    style={{
                      width: 54,
                      height: 32,
                      objectFit: 'cover',
                      borderRadius: 4,
                      border: '1px solid var(--accent)',
                    }}
                  />
                  <span style={{ flex: 1 }}>
                    Display frame attached — ask anything about your screen
                  </span>
                  <button
                    type="button"
                    className="hud-icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => setAttachedImage(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              <div className="input-row">
                <button
                  type="button"
                  className={`hud-icon-btn ${voice.isListening ? 'active' : ''}`}
                  style={{
                    width: 38,
                    height: 38,
                    border: '1px solid var(--accent-border)',
                  }}
                  title="Speak Command (Click to start/stop, or press Alt+Space)"
                  onClick={voice.toggleVoiceCommand}
                >
                  {voice.isListening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>

                <button
                  type="button"
                  className={`hud-icon-btn ${attachedImage ? 'active' : ''}`}
                  style={{
                    width: 38,
                    height: 38,
                    border: '1px solid var(--accent-border)',
                  }}
                  title="Attach Live Screen Capture"
                  onClick={() => void handleCaptureScreen()}
                >
                  <Camera size={16} />
                </button>

                <button
                  type="button"
                  className={`hud-icon-btn ${settings.wakeWordEnabled ? 'active' : ''}`}
                  style={{
                    width: 38,
                    height: 38,
                    border: '1px solid var(--accent-border)',
                  }}
                  title="Toggle Hands-Free Wake Word (Ganuu / Jarvis / Ultron)"
                  onClick={() =>
                    void handleSaveSettings({
                      wakeWordEnabled: !settings.wakeWordEnabled,
                    })
                  }
                >
                  <Radio size={16} />
                </button>

                <input
                  className="hud-input"
                  placeholder='Say or type: "Turn on bedroom light", "Fan speed 4", "Open Chrome", "Find my pictures"...'
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={isProcessing}
                />

                <button
                  type="submit"
                  className="hud-btn"
                  style={{ height: 40, padding: '0 16px' }}
                  disabled={isProcessing || !input.trim()}
                >
                  <Send size={14} /> Send
                </button>
              </div>
            </form>
          </div>
        </section>

        <IntelPanel
          memories={memories}
          reminders={reminders}
          toolLogs={toolLogs}
          smartDevices={smartDevices}
          connectedDevices={connectedDevices}
          meshInfo={meshInfo}
          lastScreenUrl={lastScreenUrl}
          proactiveWatchEnabled={settings.proactiveWatchEnabled}
          onToggleProactiveWatch={() =>
            void handleSaveSettings({
              proactiveWatchEnabled: !settings.proactiveWatchEnabled,
            })
          }
          onCaptureScreen={handleCaptureScreen}
          onAnalyzeImage={(dataUrl, prompt) =>
            void sendMessage(prompt, { imageDataUrl: dataUrl })
          }
          onAddMemory={async (content, category) => {
            await window.ganuu.addMemory(content, category);
            setMemories(await window.ganuu.getMemories());
          }}
          onDeleteMemory={async (id) => {
            await window.ganuu.deleteMemory(id);
            setMemories(await window.ganuu.getMemories());
          }}
          onAddReminder={async (title, mins) => {
            await window.ganuu.addReminder(title, Date.now() + mins * 60_000);
            setReminders(await window.ganuu.getReminders());
          }}
          onToggleReminder={async (id) => {
            setReminders(await window.ganuu.toggleReminder(id));
          }}
          onDeleteReminder={async (id) => {
            await window.ganuu.deleteReminder(id);
            setReminders(await window.ganuu.getReminders());
          }}
          onControlSmartDevice={async (id, patch) => {
            const res = await window.ganuu.controlSmartDevice(id, patch);
            setSmartDevices(res.devices);
          }}
          onAddSmartDevice={async (dev) => {
            setSmartDevices(await window.ganuu.addSmartDevice(dev));
          }}
          onDeleteSmartDevice={async (id) => {
            setSmartDevices(await window.ganuu.deleteSmartDevice(id));
          }}
          onRunSmartScene={async (scene) => {
            const res = await window.ganuu.runSmartScene(scene);
            setSmartDevices(res.devices);
            voice.speak(res.message);
          }}
          onRefreshDevices={async () => {
            setConnectedDevices(await window.ganuu.getConnectedDevices());
            setMeshInfo(await window.ganuu.getMeshInfo());
          }}
          onAddConnectedDevice={async (dev) => {
            await window.ganuu.addConnectedDevice(dev);
            setConnectedDevices(await window.ganuu.getConnectedDevices());
          }}
          onDeleteConnectedDevice={async (id) => {
            setConnectedDevices(await window.ganuu.deleteConnectedDevice(id));
          }}
        />
      </main>

      {showSettings && (
        <SettingsModal
          settings={settings}
          voices={voice.voices}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};

export default App;
