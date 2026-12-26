import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Brain,
  Camera,
  CheckCircle2,
  Eye,
  Monitor,
  Plus,
  Radar,
  Trash2,
  Video,
  VideoOff,
} from 'lucide-react';
import type {
  ConnectedDevice,
  ConnectedDeviceKind,
  DeviceMeshInfo,
  MemoryItem,
  ReminderItem,
  SmartDevice,
  SmartDevicePatch,
  ToolExecutionLog,
} from '../../shared/types';
import { SmartHomePanel } from './SmartHomePanel';
import { DeviceMeshPanel } from './DeviceMeshPanel';

interface IntelPanelProps {
  memories: MemoryItem[];
  reminders: ReminderItem[];
  toolLogs: ToolExecutionLog[];
  smartDevices: SmartDevice[];
  connectedDevices: ConnectedDevice[];
  meshInfo: DeviceMeshInfo | null;
  lastScreenUrl: string | null;
  proactiveWatchEnabled: boolean;
  onToggleProactiveWatch: () => void;
  onCaptureScreen: () => Promise<void>;
  onAnalyzeImage: (dataUrl: string, prompt: string) => void;
  onAddMemory: (content: string, category: MemoryItem['category']) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onAddReminder: (title: string, minutesFromNow: number) => Promise<void>;
  onToggleReminder: (id: string) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
  onControlSmartDevice: (id: string, patch: SmartDevicePatch) => Promise<void>;
  onAddSmartDevice: (device: Omit<SmartDevice, 'id' | 'lastUpdated'>) => Promise<void>;
  onDeleteSmartDevice: (id: string) => Promise<void>;
  onRunSmartScene: (
    scene: 'movie' | 'work' | 'goodnight' | 'all_on' | 'all_off'
  ) => Promise<void>;
  onRefreshDevices: () => Promise<void>;
  onAddConnectedDevice: (device: {
    name: string;
    kind: ConnectedDeviceKind;
    os?: string;
    ipAddress?: string;
    peerUrl?: string;
    pin?: string;
    rootPath?: string;
  }) => Promise<void>;
  onDeleteConnectedDevice: (id: string) => Promise<void>;
}

type TabKey = 'home' | 'devices' | 'optics' | 'memory' | 'reminders';

export const IntelPanel: React.FC<IntelPanelProps> = ({
  memories,
  reminders,
  smartDevices,
  connectedDevices,
  meshInfo,
  lastScreenUrl,
  proactiveWatchEnabled,
  onToggleProactiveWatch,
  onCaptureScreen,
  onAnalyzeImage,
  onAddMemory,
  onDeleteMemory,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onControlSmartDevice,
  onAddSmartDevice,
  onDeleteSmartDevice,
  onRunSmartScene,
  onRefreshDevices,
  onAddConnectedDevice,
  onDeleteConnectedDevice,
}) => {
  const [tab, setTab] = useState<TabKey>('home');
  const [memInput, setMemInput] = useState('');
  const [memCat, setMemCat] = useState<MemoryItem['category']>('fact');
  const [remTitle, setRemTitle] = useState('');
  const [remMins, setRemMins] = useState('15');
  const [webcamOn, setWebcamOn] = useState(false);
  const [webcamError, setWebcamError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleWebcam = async () => {
    setWebcamError('');
    if (webcamOn) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setWebcamOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 360 },
      });
      streamRef.current = stream;
      setWebcamOn(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setWebcamError('Webcam unavailable or permission denied.');
    }
  };

  const snapWebcam = () => {
    const video = videoRef.current;
    if (!video || !webcamOn) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    onAnalyzeImage(
      canvas.toDataURL('image/jpeg', 0.8),
      'Analyze what you see through my webcam right now.'
    );
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memInput.trim()) return;
    await onAddMemory(memInput.trim(), memCat);
    setMemInput('');
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    await onAddReminder(remTitle.trim(), Math.max(1, Number(remMins) || 10));
    setRemTitle('');
  };

  return (
    <aside className="hud-panel">
      <div className="hud-panel-header">
        <span className="hud-panel-title">
          <Radar size={14} /> Control &amp; Mesh
        </span>
        <span className="font-mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          {smartDevices.filter((d) => d.isOn).length} HOME · {connectedDevices.length} DEV
        </span>
      </div>

      <div className="tab-strip" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
        <button
          className={`tab-btn ${tab === 'home' ? 'active' : ''}`}
          onClick={() => setTab('home')}
        >
          HOME
        </button>
        <button
          className={`tab-btn ${tab === 'devices' ? 'active' : ''}`}
          onClick={() => setTab('devices')}
        >
          MESH
        </button>
        <button
          className={`tab-btn ${tab === 'optics' ? 'active' : ''}`}
          onClick={() => setTab('optics')}
        >
          VISION
        </button>
        <button
          className={`tab-btn ${tab === 'memory' ? 'active' : ''}`}
          onClick={() => setTab('memory')}
        >
          MEM
        </button>
        <button
          className={`tab-btn ${tab === 'reminders' ? 'active' : ''}`}
          onClick={() => setTab('reminders')}
        >
          ALERTS
        </button>
      </div>

      <div className="hud-panel-body">
        {tab === 'home' && (
          <SmartHomePanel
            devices={smartDevices}
            onControl={onControlSmartDevice}
            onAddDevice={onAddSmartDevice}
            onDeleteDevice={onDeleteSmartDevice}
            onRunScene={onRunSmartScene}
          />
        )}

        {tab === 'devices' && (
          <DeviceMeshPanel
            meshInfo={meshInfo}
            devices={connectedDevices}
            onRefreshDevices={onRefreshDevices}
            onAddDevice={onAddConnectedDevice}
            onDeleteDevice={onDeleteConnectedDevice}
            onAnalyzeImage={onAnalyzeImage}
          />
        )}

        {tab === 'optics' && (
          <>
            <div className="hud-card">
              <div className="section-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Monitor size={12} /> Live Display Feed
                </span>
              </div>
              {lastScreenUrl ? (
                <img
                  src={lastScreenUrl}
                  alt="Captured screen"
                  style={{
                    width: '100%',
                    borderRadius: 8,
                    border: '1px solid var(--accent-border)',
                    marginBottom: 8,
                    display: 'block',
                  }}
                />
              ) : (
                <div
                  style={{
                    height: 112,
                    borderRadius: 8,
                    border: '1px dashed var(--accent-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 12,
                    marginBottom: 8,
                  }}
                >
                  No display frame captured yet
                </div>
              )}

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="hud-btn"
                  style={{ flex: 1, padding: '6px 8px', fontSize: 10 }}
                  onClick={() => void onCaptureScreen()}
                >
                  <Camera size={12} /> Capture
                </button>
                <button
                  className="hud-btn secondary"
                  style={{ flex: 1, padding: '6px 8px', fontSize: 10 }}
                  onClick={() => {
                    if (lastScreenUrl) {
                      onAnalyzeImage(
                        lastScreenUrl,
                        'Look closely at my screen and help me with what I am working on.'
                      );
                    } else {
                      void onCaptureScreen();
                    }
                  }}
                >
                  <Eye size={12} /> Inspect
                </button>
              </div>
            </div>

            <div className="hud-card">
              <div className="section-label">
                <span>Autonomous Watch Mode</span>
                <span
                  className="font-mono"
                  style={{
                    color: proactiveWatchEnabled
                      ? 'var(--secondary)'
                      : 'var(--text-muted)',
                  }}
                >
                  {proactiveWatchEnabled ? 'ACTIVE' : 'STANDBY'}
                </span>
              </div>
              <p
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  marginBottom: 8,
                  lineHeight: 1.4,
                }}
              >
                Periodically observes your screen and speaks up proactively if it spots bugs or workflow issues.
              </p>
              <button
                className={`hud-btn ${proactiveWatchEnabled ? 'danger' : 'secondary'}`}
                style={{ width: '100%' }}
                onClick={onToggleProactiveWatch}
              >
                <Eye size={13} />
                {proactiveWatchEnabled ? 'Disengage Watch' : 'Engage Ultra Watch'}
              </button>
            </div>

            <div className="hud-card">
              <div className="section-label">
                <span>Webcam Optics</span>
              </div>
              {webcamOn && (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{
                    width: '100%',
                    borderRadius: 8,
                    border: '1px solid var(--accent-border)',
                    marginBottom: 8,
                    background: '#000',
                  }}
                />
              )}
              {webcamError && (
                <div style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 6 }}>
                  {webcamError}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="hud-btn"
                  style={{ flex: 1, padding: '6px 8px', fontSize: 10 }}
                  onClick={() => void toggleWebcam()}
                >
                  {webcamOn ? <VideoOff size={12} /> : <Video size={12} />}
                  {webcamOn ? 'Stop Cam' : 'Enable Cam'}
                </button>
                {webcamOn && (
                  <button
                    className="hud-btn secondary"
                    style={{ flex: 1, padding: '6px 8px', fontSize: 10 }}
                    onClick={snapWebcam}
                  >
                    <Camera size={12} /> Analyze Cam
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {tab === 'memory' && (
          <>
            <form
              onSubmit={(e) => void handleAddMemory(e)}
              className="hud-card"
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div className="section-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Brain size={12} /> Encode Memory
                </span>
              </div>
              <input
                className="hud-input"
                style={{ padding: '7px 10px', fontSize: 13 }}
                placeholder="Store a fact, device note, or preference..."
                value={memInput}
                onChange={(e) => setMemInput(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="hud-select"
                  style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                  value={memCat}
                  onChange={(e) => setMemCat(e.target.value as MemoryItem['category'])}
                >
                  <option value="fact">Fact</option>
                  <option value="preference">Preference</option>
                  <option value="project">Project</option>
                  <option value="device">Device</option>
                  <option value="note">Note</option>
                </select>
                <button type="submit" className="hud-btn" style={{ padding: '5px 10px' }}>
                  <Plus size={13} /> Store
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {memories.map((m) => (
                <div
                  key={m.id}
                  className="hud-card"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="font-mono"
                      style={{
                        fontSize: 9.5,
                        color: 'var(--accent)',
                        textTransform: 'uppercase',
                      }}
                    >
                      [{m.category}]
                    </span>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 2 }}>
                      {m.content}
                    </div>
                  </div>
                  <button
                    className="hud-icon-btn"
                    style={{ width: 24, height: 24, flexShrink: 0 }}
                    onClick={() => void onDeleteMemory(m.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'reminders' && (
          <>
            <form
              onSubmit={(e) => void handleAddReminder(e)}
              className="hud-card"
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div className="section-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Bell size={12} /> Schedule Alert
                </span>
              </div>
              <input
                className="hud-input"
                style={{ padding: '7px 10px', fontSize: 13 }}
                placeholder="Reminder directive..."
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="number"
                  min="1"
                  max="1440"
                  className="hud-input"
                  style={{ width: 72, padding: '6px 8px', fontSize: 13 }}
                  value={remMins}
                  onChange={(e) => setRemMins(e.target.value)}
                />
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1 }}>
                  minutes from now
                </span>
                <button type="submit" className="hud-btn" style={{ padding: '6px 10px' }}>
                  <Plus size={13} /> Set
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {reminders.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 12.5,
                    padding: 18,
                  }}
                >
                  No reminders scheduled.
                </div>
              ) : (
                reminders.map((r) => (
                  <div
                    key={r.id}
                    className="hud-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      opacity: r.completed ? 0.55 : 1,
                    }}
                  >
                    <button
                      className="hud-icon-btn"
                      style={{ width: 24, height: 24 }}
                      onClick={() => void onToggleReminder(r.id)}
                    >
                      <CheckCircle2
                        size={14}
                        color={r.completed ? 'var(--success)' : 'var(--text-muted)'}
                      />
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          textDecoration: r.completed ? 'line-through' : 'none',
                        }}
                      >
                        {r.title}
                      </div>
                      <div
                        className="font-mono"
                        style={{ fontSize: 10.5, color: 'var(--secondary)' }}
                      >
                        Due{' '}
                        {new Date(r.dueAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <button
                      className="hud-icon-btn"
                      style={{ width: 24, height: 24 }}
                      onClick={() => void onDeleteReminder(r.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
