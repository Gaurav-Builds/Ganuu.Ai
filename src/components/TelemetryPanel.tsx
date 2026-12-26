import React from 'react';
import {
  Activity,
  AppWindow,
  Battery,
  Cpu,
  FolderOpen,
  Globe,
  Play,
  Terminal,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { SystemTelemetry } from '../../shared/types';

interface TelemetryPanelProps {
  telemetry: SystemTelemetry | null;
  onQuickAction: (action: string, payload?: string) => void;
  onRunPrompt: (prompt: string) => void;
}

const CircularGauge: React.FC<{
  value: number;
  label: string;
  sub: string;
  warn?: boolean;
}> = ({ value, label, sub, warn }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const r = 28;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="gauge-card">
      <div className="gauge-ring-wrap">
        <svg width="72" height="72" viewBox="0 0 72 72">
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="5"
          />
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke={warn ? 'var(--secondary)' : 'var(--accent)'}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            transform="rotate(-90 36 36)"
            style={{
              transition: 'stroke-dashoffset 0.55s ease',
              filter: 'drop-shadow(0 0 6px var(--accent-glow))',
            }}
          />
        </svg>
        <span className="gauge-val">{clamped}%</span>
      </div>
      <div className="gauge-label">{label}</div>
      <div className="gauge-sub">{sub}</div>
    </div>
  );
};

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({
  telemetry,
  onQuickAction,
  onRunPrompt,
}) => {
  return (
    <aside className="hud-panel">
      <div className="hud-panel-header">
        <span className="hud-panel-title">
          <Activity size={14} /> System Telemetry
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
            color: telemetry?.networkOnline ? 'var(--success)' : 'var(--danger)',
          }}
        >
          {telemetry?.networkOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
          {telemetry?.networkOnline ? 'ONLINE' : 'OFFLINE'}
        </span>
      </div>

      <div className="hud-panel-body">
        <div className="gauge-grid">
          <CircularGauge
            value={telemetry?.cpuUsage ?? 0}
            label="CPU LOAD"
            sub={`${telemetry?.cpuCores ?? '--'} cores`}
            warn={(telemetry?.cpuUsage ?? 0) > 80}
          />
          <CircularGauge
            value={telemetry?.memUsage ?? 0}
            label="MEMORY"
            sub={
              telemetry
                ? `${telemetry.memUsedGb}/${telemetry.memTotalGb} GB`
                : '--'
            }
            warn={(telemetry?.memUsage ?? 0) > 85}
          />
          <CircularGauge
            value={telemetry?.diskUsage ?? 0}
            label="STORAGE C:"
            sub={
              telemetry && telemetry.diskTotalGb > 0
                ? `${telemetry.diskUsedGb}/${telemetry.diskTotalGb} GB`
                : 'Scanning...'
            }
            warn={(telemetry?.diskUsage ?? 0) > 90}
          />
          <CircularGauge
            value={telemetry?.batteryPercent ?? 100}
            label="POWER"
            sub={
              telemetry?.batteryPercent != null
                ? telemetry.isCharging
                  ? 'Charging'
                  : 'Battery'
                : 'AC Direct'
            }
            warn={
              telemetry?.batteryPercent != null && telemetry.batteryPercent < 25
            }
          />
        </div>

        {/* Host Specs */}
        <div className="hud-card">
          <div className="section-label">
            <span>Host Diagnostics</span>
            <span className="font-mono" style={{ color: 'var(--accent)' }}>
              {telemetry ? formatUptime(telemetry.uptimeSeconds) : '--'}
            </span>
          </div>
          <div
            className="font-mono"
            style={{
              fontSize: 11,
              color: 'var(--text-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>NODE:</span>
              <span style={{ color: 'var(--text-primary)' }}>
                {telemetry?.hostname || 'WORKSTATION'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>OS:</span>
              <span>Win32 {telemetry?.osRelease || ''}</span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                marginTop: 2,
                color: 'var(--text-muted)',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis',
              }}
              title={telemetry?.cpuModel}
            >
              <Cpu size={11} />
              <span>{telemetry?.cpuModel || 'Detecting processor...'}</span>
            </div>
          </div>
        </div>

        {/* Top Processes */}
        {telemetry && telemetry.topProcesses.length > 0 && (
          <div className="hud-card">
            <div className="section-label">
              <span>Top Memory Processes</span>
              <Battery size={12} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {telemetry.topProcesses.slice(0, 4).map((p, idx) => (
                <div
                  key={`${p.name}-${idx}`}
                  className="font-mono"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: 140,
                    }}
                  >
                    {p.name}
                  </span>
                  <span style={{ color: 'var(--accent)' }}>{p.memMb} MB</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick PC Control Deck */}
        <div className="hud-card">
          <div className="section-label">
            <span>Tactical PC Controls</span>
          </div>
          <div className="quick-grid">
            <button
              className="quick-btn"
              onClick={() => onQuickAction('open-app', 'vscode')}
            >
              <AppWindow size={14} color="var(--accent)" /> VS Code
            </button>
            <button
              className="quick-btn"
              onClick={() => onQuickAction('open-app', 'chrome')}
            >
              <Globe size={14} color="var(--accent)" /> Chrome
            </button>
            <button
              className="quick-btn"
              onClick={() => onQuickAction('open-app', 'terminal')}
            >
              <Terminal size={14} color="var(--accent)" /> Terminal
            </button>
            <button
              className="quick-btn"
              onClick={() => onQuickAction('open-app', 'explorer')}
            >
              <FolderOpen size={14} color="var(--accent)" /> Explorer
            </button>
            <button
              className="quick-btn"
              onClick={() => onQuickAction('media', 'play_pause')}
            >
              <Play size={14} color="var(--secondary)" /> Play/Pause
            </button>
            <button
              className="quick-btn"
              onClick={() => onQuickAction('media', 'mute')}
            >
              <VolumeX size={14} color="var(--secondary)" /> Mute
            </button>
            <button
              className="quick-btn"
              onClick={() => onQuickAction('media', 'volume_up')}
            >
              <Volume2 size={14} color="var(--accent)" /> Vol +
            </button>
            <button
              className="quick-btn"
              onClick={() => onRunPrompt('Give me my tactical briefing with system status and weather.')}
            >
              <Activity size={14} color="var(--success)" /> Briefing
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
