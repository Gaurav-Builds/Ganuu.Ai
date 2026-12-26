import { app, shell } from 'electron';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ConnectedDevice,
  ConnectedDeviceKind,
  DeviceFileEntry,
  DeviceMeshInfo,
  FilePreviewResult,
} from '../../shared/types';
import { storage } from './storage';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg']);
const DOC_EXTS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.md',
  '.rtf',
  '.xls',
  '.xlsx',
  '.csv',
  '.ppt',
  '.pptx',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.py',
  '.html',
  '.css',
]);
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac']);

function getMimeAndCategory(filename: string): {
  mimeType: string;
  category: DeviceFileEntry['category'];
} {
  const ext = path.extname(filename).toLowerCase();
  if (IMAGE_EXTS.has(ext)) {
    const map: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.bmp': 'image/bmp',
      '.svg': 'image/svg+xml',
    };
    return { mimeType: map[ext] || 'image/jpeg', category: 'image' };
  }
  if (DOC_EXTS.has(ext)) {
    const map: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.txt': 'text/plain',
      '.md': 'text/markdown',
      '.json': 'application/json',
      '.csv': 'text/csv',
      '.html': 'text/html',
    };
    return { mimeType: map[ext] || 'application/octet-stream', category: 'document' };
  }
  if (VIDEO_EXTS.has(ext)) return { mimeType: 'video/mp4', category: 'video' };
  if (AUDIO_EXTS.has(ext)) return { mimeType: 'audio/mpeg', category: 'audio' };
  return { mimeType: 'application/octet-stream', category: 'other' };
}

function getLocalLanIp(): string {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (
        !addr.internal &&
        addr.family === 'IPv4' &&
        !addr.address.startsWith('169.254.')
      ) {
        return addr.address;
      }
    }
  }
  return '127.0.0.1';
}

function getVaultRoot(): string {
  const dir = path.join(app.getPath('userData'), 'device-vault');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getDeviceVaultDir(deviceId: string): string {
  const safe = deviceId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(getVaultRoot(), safe);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeResolveUnder(rootDir: string, subPath = ''): string | null {
  const cleaned = subPath.replace(/^[/\\]+/, '');
  const resolved = path.resolve(rootDir, cleaned);
  const normRoot = path.resolve(rootDir);
  if (
    resolved !== normRoot &&
    !resolved.startsWith(normRoot + path.sep)
  ) {
    return null;
  }
  return resolved;
}

function listDirectoryEntries(
  rootDir: string,
  subPath: string,
  device: ConnectedDevice,
  source: DeviceFileEntry['source']
): { ok: boolean; files: DeviceFileEntry[]; currentPath: string; error?: string } {
  const targetDir = safeResolveUnder(rootDir, subPath);
  if (!targetDir) {
    return { ok: false, files: [], currentPath: '', error: 'Invalid path traversal.' };
  }
  if (!fs.existsSync(targetDir)) {
    return { ok: false, files: [], currentPath: subPath, error: 'Directory not found.' };
  }

  try {
    const rawEntries = fs.readdirSync(targetDir, { withFileTypes: true });
    const files: DeviceFileEntry[] = [];

    for (const entry of rawEntries) {
      if (entry.name.startsWith('.') || entry.name === 'NTUSER.DAT') continue;
      const fullPath = path.join(targetDir, entry.name);
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      let size = 0;
      let modifiedAt = Date.now();
      try {
        const st = fs.statSync(fullPath);
        size = st.size;
        modifiedAt = st.mtimeMs;
      } catch {
        continue;
      }

      if (entry.isDirectory()) {
        files.push({
          id: `${device.id}:${rel}`,
          deviceId: device.id,
          deviceName: device.name,
          name: entry.name,
          relativePath: rel,
          fullPath,
          isDirectory: true,
          size: 0,
          mimeType: 'inode/directory',
          category: 'folder',
          modifiedAt,
          source,
        });
      } else {
        const { mimeType, category } = getMimeAndCategory(entry.name);
        files.push({
          id: `${device.id}:${rel}`,
          deviceId: device.id,
          deviceName: device.name,
          name: entry.name,
          relativePath: rel,
          fullPath,
          isDirectory: false,
          size,
          mimeType,
          category,
          modifiedAt,
          source,
        });
      }
    }

    files.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return b.modifiedAt - a.modifiedAt;
    });

    return {
      ok: true,
      files: files.slice(0, 180),
      currentPath: path.relative(rootDir, targetDir).replace(/\\/g, '/'),
    };
  } catch (err) {
    return {
      ok: false,
      files: [],
      currentPath: subPath,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function searchDirectoryRecursive(
  rootDir: string,
  device: ConnectedDevice,
  source: DeviceFileEntry['source'],
  query: string,
  category: DeviceFileEntry['category'] | 'all',
  maxDepth = 3,
  limit = 25
): DeviceFileEntry[] {
  const results: DeviceFileEntry[] = [];
  const lowerQ = query.toLowerCase().trim();
  const skipDirs = new Set([
    'node_modules',
    '.git',
    'AppData',
    'Windows',
    '$Recycle.Bin',
    'dist',
    'dist-electron',
    '__pycache__',
  ]);

  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth || results.length >= limit) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= limit) break;
      if (entry.name.startsWith('.') || skipDirs.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else {
        const { mimeType, category: cat } = getMimeAndCategory(entry.name);
        if (category !== 'all' && cat !== category) continue;
        if (lowerQ && !entry.name.toLowerCase().includes(lowerQ)) continue;
        try {
          const st = fs.statSync(fullPath);
          const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          results.push({
            id: `${device.id}:${rel}`,
            deviceId: device.id,
            deviceName: device.name,
            name: entry.name,
            relativePath: rel,
            fullPath,
            isDirectory: false,
            size: st.size,
            mimeType,
            category: cat,
            modifiedAt: st.mtimeMs,
            source,
          });
        } catch {
          // ignore unreadable
        }
      }
    }
  };

  if (device.id === 'local-host') {
    // Search primary user libraries first for fast, relevant hits
    for (const folder of ['Desktop', 'Documents', 'Pictures', 'Downloads']) {
      const target = path.join(rootDir, folder);
      if (fs.existsSync(target)) walk(target, 0);
    }
  } else {
    walk(rootDir, 0);
  }

  return results;
}

// ============================================================
// COMPANION MOBILE / PEER WEB PORTAL HTML
// ============================================================
function buildCompanionPortalHtml(deviceName: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Ganuu.Ai // Device Neural Mesh Portal</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; background: #040914; color: #e8f8ff; padding: 16px; }
  .wrap { max-width: 780px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .card { background: rgba(8, 22, 42, 0.9); border: 1px solid rgba(0, 229, 255, 0.35); border-radius: 12px; padding: 14px; }
  h1 { margin: 0 0 4px; font-size: 18px; color: #00e5ff; letter-spacing: 0.08em; }
  h2 { margin: 0 0 10px; font-size: 14px; color: #00e5ff; text-transform: uppercase; letter-spacing: 0.08em; }
  .sub { font-size: 12px; color: #8cb5cc; }
  input, select, button { padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(0,229,255,0.4); background: #030a16; color: #fff; font-size: 14px; }
  button { background: rgba(0,229,255,0.2); color: #00e5ff; font-weight: 600; cursor: pointer; }
  button:hover { background: #00e5ff; color: #030916; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  .row > input { flex: 1; min-width: 140px; }
  .file-list { display: flex; flex-direction: column; gap: 6px; max-height: 340px; overflow-y: auto; margin-top: 10px; }
  .file-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; border-radius: 8px; background: rgba(0,0,0,0.35); border: 1px solid rgba(0,229,255,0.18); font-size: 13px; gap: 8px; }
  .file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .badge { font-size: 11px; color: #f5b82e; }
  #previewImg { max-width: 100%; border-radius: 8px; margin-top: 10px; display: none; border: 1px solid #00e5ff; }
  .hidden { display: none; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Ganuu.Ai // NEURAL MESH PORTAL</h1>
    <div class="sub">Host Node: ${deviceName} · Access files, pictures &amp; documents across all paired devices</div>
  </div>

  <div id="pairCard" class="card">
    <h2>1. Pair This Device to GANUU Memory</h2>
    <div class="row">
      <input id="devName" placeholder="Device Name (e.g. My Phone)" />
      <select id="devKind">
        <option value="phone">Phone</option>
        <option value="tablet">Tablet</option>
        <option value="laptop">Laptop</option>
      </select>
      <input id="pinInput" placeholder="6-Digit PIN from HUD" />
      <button onclick="pairDevice()">Connect Device</button>
    </div>
    <div id="pairStatus" class="sub" style="margin-top:8px"></div>
  </div>

  <div id="meshArea" class="hidden">
    <div class="card" style="margin-bottom:14px">
      <h2>2. Upload / Sync Files, Docs &amp; Pictures from THIS Device</h2>
      <div class="sub" style="margin-bottom:8px">Any photo or document uploaded here becomes instantly searchable &amp; viewable on ${deviceName} and via voice commands.</div>
      <div class="row">
        <input id="uploadInput" type="file" multiple />
        <button onclick="uploadFiles()">Sync to GANUU</button>
      </div>
      <div id="uploadStatus" class="sub" style="margin-top:8px"></div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <h2>3. Browse &amp; Access Files on ${deviceName}</h2>
      <div class="row">
        <button onclick="browse('Desktop')">Desktop</button>
        <button onclick="browse('Documents')">Documents</button>
        <button onclick="browse('Pictures')">Pictures</button>
        <button onclick="browse('Downloads')">Downloads</button>
        <button onclick="browse('')">Home</button>
      </div>
      <div class="row" style="margin-top:8px">
        <input id="searchBox" placeholder="Search files, docs, pictures across ALL devices..." />
        <button onclick="searchFiles()">Search All</button>
      </div>
      <div id="pathLabel" class="sub" style="margin-top:8px">Path: /</div>
      <div id="fileList" class="file-list"></div>
      <img id="previewImg" alt="Preview" />
    </div>

    <div class="card">
      <h2>4. Send Remote Command to GANUU AI</h2>
      <div class="row">
        <input id="cmdInput" placeholder="e.g. Turn on bedroom light / System status" />
        <button onclick="sendRemoteCmd()">Send Directive</button>
      </div>
      <div id="cmdStatus" class="sub" style="margin-top:8px"></div>
    </div>
  </div>
</div>

<script>
let PIN = localStorage.getItem('ganuu_pin') || '';
let DEVICE_ID = localStorage.getItem('ganuu_dev_id') || '';
if (PIN) document.getElementById('pinInput').value = PIN;

async function api(url, opts = {}) {
  opts.headers = Object.assign({ 'x-ganuu-pin': PIN }, opts.headers || {});
  const res = await fetch(url, opts);
  return res.json();
}

async function pairDevice() {
  PIN = document.getElementById('pinInput').value.trim();
  const name = document.getElementById('devName').value.trim() || 'Mobile Device';
  const kind = document.getElementById('devKind').value;
  const res = await api('/api/mesh/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, kind, os: navigator.platform || 'Mobile' })
  });
  if (res.ok) {
    DEVICE_ID = res.device.id;
    localStorage.setItem('ganuu_pin', PIN);
    localStorage.setItem('ganuu_dev_id', DEVICE_ID);
    document.getElementById('pairStatus').textContent = 'Connected as ' + res.device.name + '!';
    document.getElementById('meshArea').classList.remove('hidden');
    browse('Pictures');
  } else {
    document.getElementById('pairStatus').textContent = 'Error: ' + (res.error || 'Invalid PIN');
  }
}

async function uploadFiles() {
  const input = document.getElementById('uploadInput');
  if (!input.files.length) return;
  const status = document.getElementById('uploadStatus');
  let count = 0;
  for (const file of input.files) {
    status.textContent = 'Syncing ' + file.name + '...';
    const b64 = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.readAsDataURL(file);
    });
    const res = await api('/api/mesh/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: DEVICE_ID, fileName: file.name, base64: b64 })
    });
    if (res.ok) count++;
  }
  status.textContent = 'Synced ' + count + ' file(s) into GANUU Device Memory!';
  input.value = '';
}

function renderFiles(files) {
  const list = document.getElementById('fileList');
  const img = document.getElementById('previewImg');
  img.style.display = 'none';
  list.innerHTML = '';
  if (!files.length) { list.innerHTML = '<div class="sub">No files found.</div>'; return; }
  for (const f of files) {
    const row = document.createElement('div');
    row.className = 'file-item';
    const nameEl = document.createElement('div');
    nameEl.className = 'file-name';
    nameEl.textContent = (f.isDirectory ? '📁 ' : f.category === 'image' ? '🖼️ ' : '📄 ') + f.name;
    const actions = document.createElement('div');
    if (f.isDirectory) {
      const b = document.createElement('button');
      b.textContent = 'Open';
      b.onclick = () => browse(f.relativePath);
      actions.appendChild(b);
    } else {
      if (f.category === 'image') {
        const p = document.createElement('button');
        p.textContent = 'View';
        p.style.marginRight = '6px';
        p.onclick = () => {
          img.src = '/api/mesh/download?deviceId=' + encodeURIComponent(f.deviceId) + '&path=' + encodeURIComponent(f.relativePath) + '&pin=' + encodeURIComponent(PIN);
          img.style.display = 'block';
        };
        actions.appendChild(p);
      }
      const d = document.createElement('a');
      d.href = '/api/mesh/download?deviceId=' + encodeURIComponent(f.deviceId) + '&path=' + encodeURIComponent(f.relativePath) + '&pin=' + encodeURIComponent(PIN);
      d.download = f.name;
      d.style.color = '#00e5ff';
      d.textContent = 'Download';
      actions.appendChild(d);
    }
    row.appendChild(nameEl);
    row.appendChild(actions);
    list.appendChild(row);
  }
}

async function browse(subPath) {
  document.getElementById('pathLabel').textContent = 'Path: /' + subPath;
  const res = await api('/api/mesh/files?deviceId=local-host&path=' + encodeURIComponent(subPath));
  if (res.ok) renderFiles(res.files);
}

async function searchFiles() {
  const q = document.getElementById('searchBox').value.trim();
  const res = await api('/api/mesh/search?q=' + encodeURIComponent(q));
  if (res.ok) renderFiles(res.files);
}

async function sendRemoteCmd() {
  const txt = document.getElementById('cmdInput').value.trim();
  if (!txt) return;
  const res = await api('/api/mesh/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: txt })
  });
  document.getElementById('cmdStatus').textContent = res.ok ? 'Directive delivered to GANUU HUD!' : 'Error sending command.';
  document.getElementById('cmdInput').value = '';
}
</script>
</body>
</html>`;
}

class DeviceMeshService {
  private server: http.Server | null = null;
  private running = false;
  private onDevicesChangedCb?: (devices: ConnectedDevice[]) => void;
  private onRemoteCommandCb?: (text: string) => void;

  setCallbacks(cbs: {
    onDevicesChanged?: (devices: ConnectedDevice[]) => void;
    onRemoteCommand?: (text: string) => void;
  }) {
    this.onDevicesChangedCb = cbs.onDevicesChanged;
    this.onRemoteCommandCb = cbs.onRemoteCommand;
  }

  getMeshInfo(): DeviceMeshInfo {
    const settings = storage.getSettings();
    const ip = getLocalLanIp();
    const port = settings.meshPort || 4777;
    return {
      running: this.running,
      port,
      pin: settings.meshPin,
      localIp: ip,
      portalUrl: `http://${ip}:${port}`,
      deviceName: settings.deviceName || os.hostname(),
    };
  }

  startServer() {
    if (this.server) return;
    const settings = storage.getSettings();
    const port = settings.meshPort || 4777;

    const readJsonBody = (req: http.IncomingMessage): Promise<Record<string, unknown>> =>
      new Promise((resolve) => {
        const chunks: Buffer[] = [];
        let total = 0;
        req.on('data', (c: Buffer) => {
          total += c.length;
          if (total <= 35 * 1024 * 1024) chunks.push(c); // up to 35MB uploads
        });
        req.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')));
          } catch {
            resolve({});
          }
        });
        req.on('error', () => resolve({}));
      });

    this.server = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-ganuu-pin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const urlObj = new URL(req.url || '/', `http://localhost:${port}`);
      const pathname = urlObj.pathname;

      // Companion Web Portal UI
      if (pathname === '/' && req.method === 'GET') {
        const info = this.getMeshInfo();
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buildCompanionPortalHtml(info.deviceName));
        return;
      }

      // Auth check for /api/mesh/*
      if (pathname.startsWith('/api/mesh/')) {
        const currentPin = storage.getSettings().meshPin;
        const headerPin = String(req.headers['x-ganuu-pin'] || '');
        const queryPin = urlObj.searchParams.get('pin') || '';
        if (headerPin !== currentPin && queryPin !== currentPin) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid Pairing PIN' }));
          return;
        }
      }

      if (pathname === '/api/mesh/pair' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const remoteIp =
          (req.socket.remoteAddress || '').replace(/^::ffff:/, '') || 'LAN';
        const device = this.addConnectedDevice({
          name: String(body.name || `Device ${remoteIp}`),
          kind: (body.kind as ConnectedDeviceKind) || 'phone',
          os: String(body.os || 'Unknown OS'),
          ipAddress: remoteIp,
          peerUrl: body.peerUrl ? String(body.peerUrl) : undefined,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, device }));
        return;
      }

      if (pathname === '/api/mesh/upload' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const deviceId = String(body.deviceId || 'mobile-guest');
        const fileName = path.basename(String(body.fileName || `file_${Date.now()}`));
        const b64 = String(body.base64 || '');
        if (!b64) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Empty file payload' }));
          return;
        }
        const vaultDir = getDeviceVaultDir(deviceId);
        fs.writeFileSync(path.join(vaultDir, fileName), Buffer.from(b64, 'base64'));

        // Update syncedFileCount in device memory
        const existing = storage.getConnectedDevices().find((d) => d.id === deviceId);
        if (existing) {
          const count = fs.readdirSync(vaultDir).length;
          storage.upsertConnectedDevice({
            ...existing,
            status: 'online',
            lastSeen: Date.now(),
            syncedFileCount: count,
          });
          this.onDevicesChangedCb?.(storage.getConnectedDevices());
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, fileName }));
        return;
      }

      if (pathname === '/api/mesh/files' && req.method === 'GET') {
        const deviceId = urlObj.searchParams.get('deviceId') || 'local-host';
        const subPath = urlObj.searchParams.get('path') || '';
        const listing = await this.listDeviceFiles(deviceId, subPath);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(listing));
        return;
      }

      if (pathname === '/api/mesh/search' && req.method === 'GET') {
        const q = urlObj.searchParams.get('q') || '';
        const cat = (urlObj.searchParams.get('category') || 'all') as
          | DeviceFileEntry['category']
          | 'all';
        const files = await this.searchAllDeviceFiles(q, cat);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, files }));
        return;
      }

      if (pathname === '/api/mesh/download' && req.method === 'GET') {
        const deviceId = urlObj.searchParams.get('deviceId') || 'local-host';
        const relPath = urlObj.searchParams.get('path') || '';
        const resolved = this.resolveLocalOrVaultFilePath(deviceId, relPath);
        if (!resolved || !fs.existsSync(resolved)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'File not found' }));
          return;
        }
        const { mimeType } = getMimeAndCategory(resolved);
        res.writeHead(200, {
          'Content-Type': mimeType,
          'Content-Disposition': `inline; filename="${path.basename(resolved)}"`,
        });
        fs.createReadStream(resolved).pipe(res);
        return;
      }

      if (pathname === '/api/mesh/command' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text || '').trim();
        if (text) this.onRemoteCommandCb?.(text);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    });

    this.server.on('error', () => {
      this.running = false;
    });

    this.server.listen(port, '0.0.0.0', () => {
      this.running = true;
    });
  }

  stopServer() {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.running = false;
    }
  }

  getConnectedDevices(): ConnectedDevice[] {
    return storage.getConnectedDevices();
  }

  addConnectedDevice(input: {
    name: string;
    kind: ConnectedDeviceKind;
    os?: string;
    ipAddress?: string;
    peerUrl?: string;
    pin?: string;
    rootPath?: string;
    notes?: string;
  }): ConnectedDevice {
    const dev: ConnectedDevice = {
      id: `dev-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim() || 'Connected Device',
      kind: input.kind,
      os: input.os || 'Unknown OS',
      ipAddress: input.ipAddress || 'LAN',
      peerUrl: input.peerUrl?.trim() || undefined,
      pin: input.pin?.trim() || undefined,
      rootPath: input.rootPath?.trim() || undefined,
      status: 'online',
      lastSeen: Date.now(),
      syncedFileCount: 0,
      notes: input.notes,
    };
    const saved = storage.upsertConnectedDevice(dev);
    getDeviceVaultDir(saved.id);
    this.onDevicesChangedCb?.(storage.getConnectedDevices());
    return saved;
  }

  deleteConnectedDevice(id: string): ConnectedDevice[] {
    const next = storage.deleteConnectedDevice(id);
    this.onDevicesChangedCb?.(next);
    return next;
  }

  private resolveLocalOrVaultFilePath(
    deviceId: string,
    relativePath: string
  ): string | null {
    const device = storage.getConnectedDevices().find((d) => d.id === deviceId);
    if (!device) return null;
    if (device.id === 'local-host') {
      return safeResolveUnder(os.homedir(), relativePath);
    }
    if (device.rootPath && fs.existsSync(device.rootPath)) {
      return safeResolveUnder(device.rootPath, relativePath);
    }
    return safeResolveUnder(getDeviceVaultDir(device.id), relativePath);
  }

  async listDeviceFiles(
    deviceId: string,
    subPath = ''
  ): Promise<{ ok: boolean; files: DeviceFileEntry[]; currentPath: string; error?: string }> {
    const device = storage.getConnectedDevices().find((d) => d.id === deviceId);
    if (!device) {
      return { ok: false, files: [], currentPath: '', error: 'Device not found in memory.' };
    }

    // 1. Live Peer Laptop/PC running GANUU Mesh API
    if (device.peerUrl) {
      try {
        const base = device.peerUrl.replace(/\/+$/, '');
        const res = await fetch(
          `${base}/api/mesh/files?deviceId=local-host&path=${encodeURIComponent(subPath)}`,
          {
            headers: { 'x-ganuu-pin': device.pin || '' },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            ok: boolean;
            files: DeviceFileEntry[];
            currentPath: string;
          };
          const remapped = (data.files || []).map((f) => ({
            ...f,
            deviceId: device.id,
            deviceName: device.name,
            source: 'peer' as const,
          }));
          return { ok: true, files: remapped, currentPath: data.currentPath || subPath };
        }
      } catch {
        // Fall through to local vault for this device
      }
    }

    // 2. Host Laptop or Linked Drive / Shared Network Folder
    if (device.id === 'local-host') {
      return listDirectoryEntries(os.homedir(), subPath, device, 'local-fs');
    }
    if (device.rootPath && fs.existsSync(device.rootPath)) {
      return listDirectoryEntries(device.rootPath, subPath, device, 'local-fs');
    }

    // 3. Synced Device Vault (Phone / Tablet / Uploaded Files)
    const vaultDir = getDeviceVaultDir(device.id);
    return listDirectoryEntries(vaultDir, subPath, device, 'vault');
  }

  async searchAllDeviceFiles(
    query: string,
    category: DeviceFileEntry['category'] | 'all' = 'all'
  ): Promise<DeviceFileEntry[]> {
    const devices = storage.getConnectedDevices();
    const allResults: DeviceFileEntry[] = [];

    for (const dev of devices) {
      if (dev.id === 'local-host') {
        allResults.push(
          ...searchDirectoryRecursive(os.homedir(), dev, 'local-fs', query, category, 3, 20)
        );
      } else if (dev.rootPath && fs.existsSync(dev.rootPath)) {
        allResults.push(
          ...searchDirectoryRecursive(dev.rootPath, dev, 'local-fs', query, category, 3, 20)
        );
      } else {
        const vault = getDeviceVaultDir(dev.id);
        allResults.push(
          ...searchDirectoryRecursive(vault, dev, 'vault', query, category, 3, 20)
        );
      }

      if (dev.peerUrl) {
        try {
          const base = dev.peerUrl.replace(/\/+$/, '');
          const res = await fetch(
            `${base}/api/mesh/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(category)}`,
            {
              headers: { 'x-ganuu-pin': dev.pin || '' },
              signal: AbortSignal.timeout(5000),
            }
          );
          if (res.ok) {
            const data = (await res.json()) as { files?: DeviceFileEntry[] };
            for (const f of data.files || []) {
              allResults.push({
                ...f,
                deviceId: dev.id,
                deviceName: dev.name,
                source: 'peer',
              });
            }
          }
        } catch {
          // Peer offline
        }
      }
    }

    return allResults.slice(0, 60);
  }

  async previewDeviceFile(
    deviceId: string,
    relativePath: string
  ): Promise<FilePreviewResult> {
    const device = storage.getConnectedDevices().find((d) => d.id === deviceId);
    if (!device) {
      return {
        ok: false,
        name: path.basename(relativePath),
        mimeType: 'application/octet-stream',
        category: 'other',
        error: 'Device not found.',
      };
    }

    const { mimeType, category } = getMimeAndCategory(relativePath);
    let buffer: Buffer | null = null;

    if (device.peerUrl) {
      try {
        const base = device.peerUrl.replace(/\/+$/, '');
        const res = await fetch(
          `${base}/api/mesh/download?deviceId=local-host&path=${encodeURIComponent(relativePath)}`,
          {
            headers: { 'x-ganuu-pin': device.pin || '' },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (res.ok) {
          buffer = Buffer.from(await res.arrayBuffer());
        }
      } catch {
        // fallback below
      }
    }

    if (!buffer) {
      const localPath = this.resolveLocalOrVaultFilePath(deviceId, relativePath);
      if (!localPath || !fs.existsSync(localPath)) {
        return {
          ok: false,
          name: path.basename(relativePath),
          mimeType,
          category,
          error: 'File not found on device.',
        };
      }
      const stat = fs.statSync(localPath);
      if (stat.size > 12 * 1024 * 1024) {
        return {
          ok: false,
          name: path.basename(relativePath),
          mimeType,
          category,
          size: stat.size,
          error: 'File too large for inline preview (>12 MB). Click "Open on Laptop" instead.',
        };
      }
      buffer = fs.readFileSync(localPath);
    }

    if (category === 'image') {
      return {
        ok: true,
        name: path.basename(relativePath),
        mimeType,
        category,
        size: buffer.length,
        dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
      };
    }

    const ext = path.extname(relativePath).toLowerCase();
    if (['.txt', '.md', '.json', '.csv', '.ts', '.tsx', '.js', '.py', '.html', '.css'].includes(ext)) {
      return {
        ok: true,
        name: path.basename(relativePath),
        mimeType,
        category,
        size: buffer.length,
        textContent: buffer.toString('utf-8').slice(0, 10000),
      };
    }

    return {
      ok: true,
      name: path.basename(relativePath),
      mimeType,
      category,
      size: buffer.length,
      textContent: `Binary ${category} file (${Math.round(buffer.length / 1024)} KB). Click "Open on Laptop" to view in its native app.`,
    };
  }

  async openDeviceFileOnLaptop(
    deviceId: string,
    relativePath: string
  ): Promise<{ ok: boolean; message: string }> {
    const device = storage.getConnectedDevices().find((d) => d.id === deviceId);
    if (!device) return { ok: false, message: 'Device not found.' };

    // If peer remote laptop, download to local temp cache and open natively!
    if (device.peerUrl) {
      try {
        const base = device.peerUrl.replace(/\/+$/, '');
        const res = await fetch(
          `${base}/api/mesh/download?deviceId=local-host&path=${encodeURIComponent(relativePath)}`,
          {
            headers: { 'x-ganuu-pin': device.pin || '' },
            signal: AbortSignal.timeout(15000),
          }
        );
        if (res.ok) {
          const cacheDir = path.join(os.tmpdir(), 'ganuu-mesh-downloads');
          fs.mkdirSync(cacheDir, { recursive: true });
          const outFile = path.join(cacheDir, path.basename(relativePath));
          fs.writeFileSync(outFile, Buffer.from(await res.arrayBuffer()));
          const err = await shell.openPath(outFile);
          return err
            ? { ok: false, message: err }
            : { ok: true, message: `Downloaded and opened ${path.basename(relativePath)} from ${device.name}.` };
        }
      } catch (err) {
        return {
          ok: false,
          message: `Failed to fetch from peer ${device.name}: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    const localPath = this.resolveLocalOrVaultFilePath(deviceId, relativePath);
    if (!localPath || !fs.existsSync(localPath)) {
      return { ok: false, message: 'File not found.' };
    }
    const err = await shell.openPath(localPath);
    return err
      ? { ok: false, message: err }
      : { ok: true, message: `Opened ${path.basename(localPath)} from ${device.name}.` };
  }
}

export const deviceMesh = new DeviceMeshService();
