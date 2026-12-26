import React, { useState } from 'react';
import {
  Fan,
  Lightbulb,
  Plug,
  Plus,
  Power,
  Snowflake,
  Sparkles,
  Trash2,
  Tv,
  Zap,
} from 'lucide-react';
import type {
  SmartDevice,
  SmartDevicePatch,
  SmartDeviceType,
} from '../../shared/types';

interface SmartHomePanelProps {
  devices: SmartDevice[];
  onControl: (id: string, patch: SmartDevicePatch) => Promise<void>;
  onAddDevice: (device: Omit<SmartDevice, 'id' | 'lastUpdated'>) => Promise<void>;
  onDeleteDevice: (id: string) => Promise<void>;
  onRunScene: (
    scene: 'movie' | 'work' | 'goodnight' | 'all_on' | 'all_off'
  ) => Promise<void>;
}

const DeviceIcon: React.FC<{ type: SmartDeviceType; on: boolean }> = ({
  type,
  on,
}) => {
  const color = on ? 'var(--accent)' : 'var(--text-muted)';
  switch (type) {
    case 'light':
      return <Lightbulb size={15} color={on ? '#f5b82e' : color} />;
    case 'fan':
      return <Fan size={15} color={color} />;
    case 'ac':
      return <Snowflake size={15} color={color} />;
    case 'tv':
      return <Tv size={15} color={color} />;
    case 'plug':
      return <Plug size={15} color={color} />;
    default:
      return <Zap size={15} color={color} />;
  }
};

export const SmartHomePanel: React.FC<SmartHomePanelProps> = ({
  devices,
  onControl,
  onAddDevice,
  onDeleteDevice,
  onRunScene,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [room, setRoom] = useState('Bedroom');
  const [type, setType] = useState<SmartDeviceType>('light');
  const [integration, setIntegration] =
    useState<SmartDevice['integration']>('virtual');
  const [entityId, setEntityId] = useState('');
  const [onUrl, setOnUrl] = useState('');
  const [offUrl, setOffUrl] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAddDevice({
      name: name.trim(),
      room: room.trim() || 'Home',
      type,
      isOn: false,
      brightness: type === 'light' ? 80 : undefined,
      speed: type === 'fan' ? 3 : undefined,
      temperature: type === 'ac' ? 23 : undefined,
      integration,
      entityId: entityId.trim() || undefined,
      onUrl: onUrl.trim() || undefined,
      offUrl: offUrl.trim() || undefined,
    });
    setName('');
    setEntityId('');
    setOnUrl('');
    setOffUrl('');
    setShowAdd(false);
  };

  const activeCount = devices.filter((d) => d.isOn).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Scenes Bar */}
      <div className="hud-card" style={{ padding: '9px 10px' }}>
        <div className="section-label">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Sparkles size={12} /> Home Scenes ({activeCount}/{devices.length} ON)
          </span>
          <button
            className="hud-icon-btn"
            style={{ width: 22, height: 22 }}
            title="Add smart light, fan, or appliance"
            onClick={() => setShowAdd((s) => !s)}
          >
            <Plus size={13} />
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {(
            [
              ['work', 'Work'],
              ['movie', 'Movie'],
              ['goodnight', 'Night'],
              ['all_on', 'All On'],
              ['all_off', 'All Off'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className="quick-btn"
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              onClick={() => void onRunScene(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Smart Device Form */}
      {showAdd && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="hud-card"
          style={{ display: 'flex', flexDirection: 'column', gap: 7 }}
        >
          <div className="section-label">Add Appliance / Relay</div>
          <input
            className="hud-input"
            style={{ padding: '6px 8px', fontSize: 12.5 }}
            placeholder="Name (e.g. Balcony Light, Hall Fan)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="hud-input"
              style={{ flex: 1, padding: '6px 8px', fontSize: 12.5 }}
              placeholder="Room"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
            />
            <select
              className="hud-select"
              style={{ padding: '5px 6px', fontSize: 12 }}
              value={type}
              onChange={(e) => setType(e.target.value as SmartDeviceType)}
            >
              <option value="light">Light</option>
              <option value="fan">Fan</option>
              <option value="ac">AC</option>
              <option value="tv">TV</option>
              <option value="appliance">Appliance</option>
              <option value="plug">Smart Plug</option>
            </select>
          </div>
          <select
            className="hud-select"
            style={{ padding: '5px 6px', fontSize: 12 }}
            value={integration}
            onChange={(e) =>
              setIntegration(e.target.value as SmartDevice['integration'])
            }
          >
            <option value="virtual">HUD Smart Twin (Built-in)</option>
            <option value="webhook">ESP32 / Tasmota / Wi-Fi Relay URL</option>
            <option value="home_assistant">Home Assistant Entity</option>
          </select>

          {integration === 'webhook' && (
            <>
              <input
                className="hud-input font-mono"
                style={{ padding: '5px 8px', fontSize: 11 }}
                placeholder="ON URL (e.g. http://192.168.1.50/relay/1/on)"
                value={onUrl}
                onChange={(e) => setOnUrl(e.target.value)}
              />
              <input
                className="hud-input font-mono"
                style={{ padding: '5px 8px', fontSize: 11 }}
                placeholder="OFF URL (e.g. http://192.168.1.50/relay/1/off)"
                value={offUrl}
                onChange={(e) => setOffUrl(e.target.value)}
              />
            </>
          )}

          {integration === 'home_assistant' && (
            <input
              className="hud-input font-mono"
              style={{ padding: '5px 8px', fontSize: 11 }}
              placeholder="Entity ID (e.g. light.bedroom or fan.ceiling)"
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
            />
          )}

          <button type="submit" className="hud-btn" style={{ padding: '6px 10px' }}>
            <Plus size={13} /> Register Appliance
          </button>
        </form>
      )}

      {/* Device Cards */}
      {devices.map((dev) => (
        <div
          key={dev.id}
          className="hud-card"
          style={{
            padding: '9px 10px',
            borderColor: dev.isOn ? 'var(--accent)' : 'var(--accent-border)',
            boxShadow: dev.isOn ? 'inset 0 0 14px var(--accent-soft)' : 'none',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <DeviceIcon type={dev.type} on={dev.isOn} />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {dev.name}
                </div>
                <div className="font-mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  {dev.room} · {dev.integration === 'virtual' ? 'HUD' : dev.integration.toUpperCase()}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                className={`hud-icon-btn ${dev.isOn ? 'active' : ''}`}
                style={{ width: 28, height: 28 }}
                title={dev.isOn ? 'Turn Off' : 'Turn On'}
                onClick={() => void onControl(dev.id, { isOn: !dev.isOn })}
              >
                <Power size={13} />
              </button>
              <button
                className="hud-icon-btn"
                style={{ width: 24, height: 24 }}
                title="Remove device"
                onClick={() => void onDeleteDevice(dev.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>

          {/* Light Brightness Slider */}
          {dev.type === 'light' && dev.isOn && (
            <div
              style={{
                marginTop: 7,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11,
                color: 'var(--text-secondary)',
              }}
            >
              <span className="font-mono">{dev.brightness ?? 80}%</span>
              <input
                type="range"
                min="10"
                max="100"
                step="5"
                value={dev.brightness ?? 80}
                style={{ flex: 1 }}
                onChange={(e) =>
                  void onControl(dev.id, {
                    isOn: true,
                    brightness: Number(e.target.value),
                  })
                }
              />
            </div>
          )}

          {/* Fan Speed Selector */}
          {dev.type === 'fan' && dev.isOn && (
            <div style={{ marginTop: 7, display: 'flex', gap: 4 }}>
              {[1, 2, 3, 4, 5].map((spd) => (
                <button
                  key={spd}
                  className="quick-btn"
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    padding: '3px 0',
                    fontSize: 11,
                    borderColor:
                      dev.speed === spd ? 'var(--accent)' : 'var(--accent-border)',
                    background:
                      dev.speed === spd ? 'var(--accent-soft)' : 'rgba(0,0,0,0.25)',
                  }}
                  onClick={() =>
                    void onControl(dev.id, { isOn: true, speed: spd })
                  }
                >
                  {spd}
                </button>
              ))}
            </div>
          )}

          {/* AC Temperature Control */}
          {dev.type === 'ac' && dev.isOn && (
            <div
              style={{
                marginTop: 7,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
              }}
            >
              <button
                className="quick-btn"
                style={{ padding: '2px 10px' }}
                onClick={() =>
                  void onControl(dev.id, {
                    isOn: true,
                    temperature: Math.max(16, (dev.temperature ?? 23) - 1),
                  })
                }
              >
                -
              </button>
              <span className="font-hud" style={{ color: 'var(--accent)' }}>
                {dev.temperature ?? 23}°C
              </span>
              <button
                className="quick-btn"
                style={{ padding: '2px 10px' }}
                onClick={() =>
                  void onControl(dev.id, {
                    isOn: true,
                    temperature: Math.min(30, (dev.temperature ?? 23) + 1),
                  })
                }
              >
                +
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
