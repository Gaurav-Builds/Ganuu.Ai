import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  HardDrive,
  Image as ImageIcon,
  Laptop,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  ConnectedDevice,
  ConnectedDeviceKind,
  DeviceFileEntry,
  DeviceMeshInfo,
  FilePreviewResult,
} from '../../shared/types';

interface DeviceMeshPanelProps {
  meshInfo: DeviceMeshInfo | null;
  devices: ConnectedDevice[];
  onRefreshDevices: () => Promise<void>;
  onAddDevice: (device: {
    name: string;
    kind: ConnectedDeviceKind;
    os?: string;
    ipAddress?: string;
    peerUrl?: string;
    pin?: string;
    rootPath?: string;
  }) => Promise<void>;
  onDeleteDevice: (id: string) => Promise<void>;
  onAnalyzeImage: (dataUrl: string, prompt: string) => void;
}

const KindIcon: React.FC<{ kind: ConnectedDeviceKind }> = ({ kind }) => {
  switch (kind) {
    case 'phone':
      return <Smartphone size={14} color="var(--accent)" />;
    case 'tablet':
      return <Tablet size={14} color="var(--accent)" />;
    case 'drive':
      return <HardDrive size={14} color="var(--secondary)" />;
    default:
      return <Laptop size={14} color="var(--accent)" />;
  }
};

export const DeviceMeshPanel: React.FC<DeviceMeshPanelProps> = ({
  meshInfo,
  devices,
  onRefreshDevices,
  onAddDevice,
  onDeleteDevice,
  onAnalyzeImage,
}) => {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('local-host');
  const [currentPath, setCurrentPath] = useState<string>('');
  const [files, setFiles] = useState<DeviceFileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'image' | 'document'>('all');
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [preview, setPreview] = useState<FilePreviewResult | null>(null);
  const [previewFile, setPreviewFile] = useState<DeviceFileEntry | null>(null);
  const [copied, setCopied] = useState(false);

  // Add Device form
  const [showAdd, setShowAdd] = useState(false);
  const [devName, setDevName] = useState('');
  const [devKind, setDevKind] = useState<ConnectedDeviceKind>('laptop');
  const [peerUrl, setPeerUrl] = useState('');
  const [peerPin, setPeerPin] = useState('');
  const [rootPath, setRootPath] = useState('');

  const loadFolder = async (devId: string, subPath = '') => {
    setLoading(true);
    setIsSearchMode(false);
    try {
      const res = await window.ganuu.listDeviceFiles(devId, subPath);
      setFiles(res.files || []);
      setCurrentPath(res.currentPath || '');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFolder(selectedDeviceId, selectedDeviceId === 'local-host' ? 'Desktop' : '');
  }, [selectedDeviceId]);

  const handleGlobalSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setIsSearchMode(true);
    try {
      const res = await window.ganuu.searchAllDeviceFiles(
        searchQuery.trim(),
        categoryFilter
      );
      setFiles(res);
    } finally {
      setLoading(false);
    }
  };

  const handlePreview = async (file: DeviceFileEntry) => {
    setPreviewFile(file);
    const res = await window.ganuu.previewDeviceFile(file.deviceId, file.relativePath);
    setPreview(res);
  };

  const handleOpenNative = async (file: DeviceFileEntry) => {
    await window.ganuu.openDeviceFileOnLaptop(file.deviceId, file.relativePath);
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devName.trim()) return;
    await onAddDevice({
      name: devName.trim(),
      kind: devKind,
      os: devKind === 'phone' ? 'Android / iOS' : 'Windows / Network',
      ipAddress: peerUrl ? peerUrl.replace(/^https?:\/\//, '').split(':')[0] : 'Local/LAN',
      peerUrl: peerUrl.trim() || undefined,
      pin: peerPin.trim() || undefined,
      rootPath: rootPath.trim() || undefined,
    });
    setDevName('');
    setPeerUrl('');
    setPeerPin('');
    setRootPath('');
    setShowAdd(false);
  };

  const goUp = () => {
    if (!currentPath) return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    void loadFolder(selectedDeviceId, parts.join('/'));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live Neural Mesh Hub Pairing Card */}
      <div className="hud-card" style={{ padding: '9px 10px' }}>
        <div className="section-label">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Wifi size={12} color="var(--success)" /> Neural Device Mesh
          </span>
          <span className="font-mono" style={{ color: 'var(--secondary)' }}>
            PIN: {meshInfo?.pin || '------'}
          </span>
        </div>
        <div
          className="font-mono"
          style={{
            fontSize: 11,
            color: 'var(--accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            background: 'rgba(0,0,0,0.35)',
            padding: '5px 8px',
            borderRadius: 6,
            border: '1px solid var(--accent-border)',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {meshInfo?.portalUrl || 'Starting mesh...'}
          </span>
          <button
            className="hud-icon-btn"
            style={{ width: 22, height: 22 }}
            title="Copy Pairing URL + PIN"
            onClick={() => {
              if (!meshInfo) return;
              void navigator.clipboard.writeText(
                `${meshInfo.portalUrl} (PIN: ${meshInfo.pin})`
              );
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            <Copy size={12} />
          </button>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 5 }}>
          {copied
            ? 'Copied URL & PIN! Open it on your phone or another laptop on Wi-Fi.'
            : 'Open this URL on any phone/tablet/laptop on Wi-Fi to pair & share files, photos, and docs.'}
        </div>
      </div>

      {/* Connected Devices Selector */}
      <div className="hud-card" style={{ padding: '9px 10px' }}>
        <div className="section-label">
          <span>Connected Devices ({devices.length})</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              className="hud-icon-btn"
              style={{ width: 22, height: 22 }}
              title="Refresh devices"
              onClick={() => void onRefreshDevices()}
            >
              <RefreshCw size={12} />
            </button>
            <button
              className="hud-icon-btn"
              style={{ width: 22, height: 22 }}
              title="Link peer laptop, drive, or phone"
              onClick={() => setShowAdd((s) => !s)}
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {devices.map((dev) => (
            <div
              key={dev.id}
              onClick={() => setSelectedDeviceId(dev.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '6px 8px',
                borderRadius: 7,
                cursor: 'pointer',
                border: `1px solid ${selectedDeviceId === dev.id ? 'var(--accent)' : 'var(--accent-border)'}`,
                background:
                  selectedDeviceId === dev.id
                    ? 'var(--accent-soft)'
                    : 'rgba(0,0,0,0.25)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <KindIcon kind={dev.kind} />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {dev.name}
                  </div>
                  <div className="font-mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                    {dev.ipAddress} · {dev.syncedFileCount > 0 ? `${dev.syncedFileCount} synced` : dev.kind}
                  </div>
                </div>
              </div>
              {dev.id !== 'local-host' && (
                <button
                  className="hud-icon-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteDevice(dev.id);
                    if (selectedDeviceId === dev.id) setSelectedDeviceId('local-host');
                  }}
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Add Peer Device / Drive Form */}
      {showAdd && (
        <form
          onSubmit={(e) => void handleAddDevice(e)}
          className="hud-card"
          style={{ display: 'flex', flexDirection: 'column', gap: 7 }}
        >
          <div className="section-label">Link Remote Laptop / Drive</div>
          <input
            className="hud-input"
            style={{ padding: '6px 8px', fontSize: 12 }}
            placeholder="Device Name (e.g. Office PC, USB Drive, Phone)"
            value={devName}
            onChange={(e) => setDevName(e.target.value)}
          />
          <select
            className="hud-select"
            style={{ padding: '5px 6px', fontSize: 12 }}
            value={devKind}
            onChange={(e) => setDevKind(e.target.value as ConnectedDeviceKind)}
          >
            <option value="laptop">Peer Laptop (GANUU Mesh URL)</option>
            <option value="drive">External Drive / Network Share Folder</option>
            <option value="phone">Phone / Tablet (Vault Node)</option>
          </select>
          {devKind === 'laptop' && (
            <>
              <input
                className="hud-input font-mono"
                style={{ padding: '5px 8px', fontSize: 11 }}
                placeholder="Peer URL (e.g. http://192.168.1.42:4777)"
                value={peerUrl}
                onChange={(e) => setPeerUrl(e.target.value)}
              />
              <input
                className="hud-input font-mono"
                style={{ padding: '5px 8px', fontSize: 11 }}
                placeholder="Peer 6-Digit PIN"
                value={peerPin}
                onChange={(e) => setPeerPin(e.target.value)}
              />
            </>
          )}
          {devKind === 'drive' && (
            <input
              className="hud-input font-mono"
              style={{ padding: '5px 8px', fontSize: 11 }}
              placeholder="Folder Path (e.g. E:\\ or \\\\PC\\Shared)"
              value={rootPath}
              onChange={(e) => setRootPath(e.target.value)}
            />
          )}
          <button type="submit" className="hud-btn" style={{ padding: '6px 10px' }}>
            <Plus size={13} /> Save to Device Memory
          </button>
        </form>
      )}

      {/* Universal Cross-Device File, Document & Picture Browser */}
      <div className="hud-card" style={{ padding: '9px 10px' }}>
        <div className="section-label">
          <span>Universal File Access</span>
          {!isSearchMode && currentPath && (
            <button
              className="hud-icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={goUp}
              title="Up folder"
            >
              <ArrowLeft size={12} />
            </button>
          )}
        </div>

        {/* Search All Connected Devices */}
        <form
          onSubmit={(e) => void handleGlobalSearch(e)}
          style={{ display: 'flex', gap: 5, marginBottom: 7 }}
        >
          <input
            className="hud-input"
            style={{ padding: '5px 8px', fontSize: 12 }}
            placeholder="Search ALL devices..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button type="submit" className="hud-btn" style={{ padding: '5px 8px' }}>
            <Search size={12} />
          </button>
        </form>

        {/* Quick Filter Chips */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 7, flexWrap: 'wrap' }}>
          {(
            [
              ['all', 'All'],
              ['image', 'Pictures'],
              ['document', 'Docs'],
            ] as const
          ).map(([cat, label]) => (
            <button
              key={cat}
              className="quick-btn"
              style={{
                padding: '3px 8px',
                fontSize: 11,
                borderColor:
                  categoryFilter === cat ? 'var(--accent)' : 'var(--accent-border)',
              }}
              onClick={() => {
                setCategoryFilter(cat);
                void window.ganuu
                  .searchAllDeviceFiles(searchQuery.trim(), cat)
                  .then((r) => {
                    setIsSearchMode(true);
                    setFiles(r);
                  });
              }}
            >
              {label}
            </button>
          ))}
          {selectedDeviceId === 'local-host' && (
            <>
              <button
                className="quick-btn"
                style={{ padding: '3px 7px', fontSize: 11 }}
                onClick={() => void loadFolder('local-host', 'Pictures')}
              >
                Pics
              </button>
              <button
                className="quick-btn"
                style={{ padding: '3px 7px', fontSize: 11 }}
                onClick={() => void loadFolder('local-host', 'Documents')}
              >
                DocsDir
              </button>
            </>
          )}
        </div>

        {/* File Preview Box */}
        {preview && previewFile && (
          <div
            style={{
              marginBottom: 8,
              padding: 8,
              borderRadius: 8,
              background: 'rgba(0,0,0,0.48)',
              border: '1px solid var(--accent)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 6,
                fontSize: 11.5,
              }}
            >
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                {preview.name}
              </span>
              <button
                className="hud-icon-btn"
                style={{ width: 20, height: 20 }}
                onClick={() => setPreview(null)}
              >
                <X size={12} />
              </button>
            </div>
            {preview.dataUrl && (
              <img
                src={preview.dataUrl}
                alt={preview.name}
                style={{
                  width: '100%',
                  maxHeight: 160,
                  objectFit: 'contain',
                  borderRadius: 6,
                  marginBottom: 6,
                }}
              />
            )}
            {preview.textContent && (
              <pre
                className="font-mono"
                style={{
                  fontSize: 10.5,
                  color: 'var(--text-secondary)',
                  maxHeight: 110,
                  overflow: 'auto',
                  whiteSpace: 'pre-wrap',
                  marginBottom: 6,
                }}
              >
                {preview.textContent}
              </pre>
            )}
            {preview.error && (
              <div style={{ fontSize: 11, color: 'var(--secondary)', marginBottom: 6 }}>
                {preview.error}
              </div>
            )}
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                className="hud-btn"
                style={{ flex: 1, padding: '4px 8px', fontSize: 10 }}
                onClick={() => void handleOpenNative(previewFile)}
              >
                <ExternalLink size={11} /> Open on Laptop
              </button>
              {preview.dataUrl && (
                <button
                  className="hud-btn secondary"
                  style={{ flex: 1, padding: '4px 8px', fontSize: 10 }}
                  onClick={() =>
                    onAnalyzeImage(
                      preview.dataUrl!,
                      `Analyze this picture "${preview.name}" from ${previewFile.deviceName}.`
                    )
                  }
                >
                  <Eye size={11} /> Ask AI
                </button>
              )}
            </div>
          </div>
        )}

        {/* File Listing */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            maxHeight: 230,
            overflowY: 'auto',
          }}
        >
          {loading ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: 10 }}>
              Scanning device storage...
            </div>
          ) : files.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: 10 }}>
              No files here yet. Upload from a paired phone or select another folder.
            </div>
          ) : (
            files.slice(0, 35).map((f) => (
              <div
                key={f.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '5px 7px',
                  borderRadius: 6,
                  background: 'rgba(0,0,0,0.28)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  fontSize: 12,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    minWidth: 0,
                    flex: 1,
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    if (f.isDirectory) {
                      void loadFolder(f.deviceId, f.relativePath);
                    } else {
                      void handlePreview(f);
                    }
                  }}
                >
                  {f.isDirectory ? (
                    <Folder size={13} color="var(--secondary)" />
                  ) : f.category === 'image' ? (
                    <ImageIcon size={13} color="var(--accent)" />
                  ) : (
                    <FileText size={13} color="var(--text-secondary)" />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={f.name}
                    >
                      {f.name}
                    </div>
                    {isSearchMode && (
                      <div className="font-mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                        {f.deviceName}
                      </div>
                    )}
                  </div>
                </div>

                {!f.isDirectory && (
                  <button
                    className="hud-icon-btn"
                    style={{ width: 22, height: 22 }}
                    title="Open on this laptop"
                    onClick={() => void handleOpenNative(f)}
                  >
                    <ExternalLink size={11} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
