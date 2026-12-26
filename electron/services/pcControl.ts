import { app, clipboard, desktopCapturer, shell } from 'electron';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import type {
  PendingCommandApproval,
  ScreenCaptureResult,
} from '../../shared/types';

const execFileAsync = promisify(execFile);

const APP_ALIASES: Record<string, { target: string }> = {
  notepad: { target: 'notepad.exe' },
  calculator: { target: 'calc.exe' },
  calc: { target: 'calc.exe' },
  explorer: { target: 'explorer.exe' },
  files: { target: 'explorer.exe' },
  'file explorer': { target: 'explorer.exe' },
  paint: { target: 'mspaint.exe' },
  cmd: { target: 'cmd.exe' },
  terminal: { target: 'wt.exe' },
  powershell: { target: 'powershell.exe' },
  'task manager': { target: 'taskmgr.exe' },
  taskmgr: { target: 'taskmgr.exe' },
  settings: { target: 'ms-settings:' },
  camera: { target: 'microsoft.windows.camera:' },
  clock: { target: 'ms-clock:' },
  store: { target: 'ms-windows-store:' },
  chrome: { target: 'chrome' },
  'google chrome': { target: 'chrome' },
  edge: { target: 'msedge' },
  'microsoft edge': { target: 'msedge' },
  firefox: { target: 'firefox' },
  vscode: { target: 'code' },
  'vs code': { target: 'code' },
  code: { target: 'code' },
  spotify: { target: 'spotify:' },
  discord: { target: 'discord:' },
  whatsapp: { target: 'whatsapp:' },
  word: { target: 'winword' },
  excel: { target: 'excel' },
  powerpoint: { target: 'powerpnt' },
  youtube: { target: 'https://www.youtube.com' },
  github: { target: 'https://github.com' },
  gmail: { target: 'https://mail.google.com' },
  instagram: { target: 'https://www.instagram.com' },
  chatgpt: { target: 'https://chatgpt.com' },
};

const RISKY_COMMAND_PATTERNS = [
  /\b(rm|del|erase|rmdir|rd|remove-item)\b/i,
  /\b(format|diskpart|cipher|bcdedit|sfc)\b/i,
  /\b(shutdown|restart-computer|stop-computer|logoff)\b/i,
  /\b(reg\s+delete|reg\s+add|set-executionpolicy)\b/i,
  /\b(taskkill|stop-process|kill)\b/i,
  /\b(net\s+user|icacls|takeown|chkdsk)\b/i,
  /(>|>>|\|\s*set-content|\|\s*out-file)/i,
];

const SAFE_READONLY_PATTERNS = [
  /^\s*(get-date|whoami|hostname|ipconfig|systeminfo|get-childitem|dir|ls|pwd|get-location|get-process|get-service|node\s+-v|python\s+--version|git\s+status|git\s+log)\b/i,
];

const pendingApprovals = new Map<string, PendingCommandApproval>();

function resolveScriptPath(scriptName: string): string {
  const candidates = [
    path.join(process.cwd(), 'scripts', scriptName),
    path.join(app.getAppPath(), 'scripts', scriptName),
    path.join(__dirname, '..', 'scripts', scriptName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function runLaptopAutomation(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; message: string; [key: string]: unknown }> {
  return new Promise((resolve) => {
    const scriptPath = resolveScriptPath('laptop_control.py');
    const child = spawn('python', [scriptPath], { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let done = false;

    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        child.kill();
        resolve({ ok: false, message: 'Laptop automation timed out.' });
      }
    }, 10000);

    child.stdout.on('data', (c) => (stdout += c.toString()));
    child.stderr.on('data', (c) => (stderr += c.toString()));
    child.on('error', (err) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve({ ok: false, message: err.message });
      }
    });
    child.on('close', () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const last = stdout.trim().split('\n').pop() || '';
      try {
        resolve(JSON.parse(last));
      } catch {
        resolve({
          ok: false,
          message: stderr.trim() || stdout.trim() || 'Automation execution failed.',
        });
      }
    });

    try {
      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    } catch {
      // ignore
    }
  });
}

export function isCommandRisky(command: string): boolean {
  if (RISKY_COMMAND_PATTERNS.some((re) => re.test(command))) return true;
  if (SAFE_READONLY_PATTERNS.some((re) => re.test(command))) return false;
  return true;
}

export function queueCommandApproval(
  command: string,
  reason: string
): PendingCommandApproval {
  const approval: PendingCommandApproval = {
    id: `cmd-${crypto.randomUUID().slice(0, 8)}`,
    command,
    reason,
    createdAt: Date.now(),
  };
  pendingApprovals.set(approval.id, approval);
  return approval;
}

export async function resolveCommandApproval(
  approvalId: string,
  approved: boolean
): Promise<{ ok: boolean; output: string }> {
  const item = pendingApprovals.get(approvalId);
  if (!item) {
    return {
      ok: false,
      output: 'Command approval request expired or not found.',
    };
  }
  pendingApprovals.delete(approvalId);
  if (!approved) {
    return {
      ok: false,
      output: `Execution denied by operator: ${item.command}`,
    };
  }
  return executePowerShell(item.command);
}

export async function executePowerShell(
  command: string
): Promise<{ ok: boolean; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { timeout: 15000, maxBuffer: 1024 * 512, windowsHide: true }
    );
    const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
    return {
      ok: true,
      output: combined || 'Command completed with no output.',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, output: `Execution error: ${message}` };
  }
}

export async function openApplication(
  appName: string
): Promise<{ ok: boolean; message: string }> {
  const clean = appName.trim();
  const key = clean.toLowerCase();
  const mapped = APP_ALIASES[key];

  try {
    if (mapped) {
      if (
        mapped.target.startsWith('http://') ||
        mapped.target.startsWith('https://') ||
        mapped.target.endsWith(':')
      ) {
        await shell.openExternal(mapped.target);
        return { ok: true, message: `Launched ${clean}.` };
      }
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Start-Process '${mapped.target.replace(/'/g, "''")}'`,
        ],
        { timeout: 8000, windowsHide: true }
      );
      return { ok: true, message: `Launched ${clean} (${mapped.target}).` };
    }

    if (/^https?:\/\//i.test(clean)) {
      await shell.openExternal(clean);
      return { ok: true, message: `Opened URL ${clean}.` };
    }

    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Start-Process '${clean.replace(/'/g, "''")}'`,
      ],
      { timeout: 8000, windowsHide: true }
    );
    return { ok: true, message: `Launched ${clean}.` };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Could not launch "${clean}": ${message}` };
  }
}

export async function closeApplication(
  appName: string
): Promise<{ ok: boolean; message: string }> {
  const clean = appName.trim().replace(/\.exe$/i, '');
  const processMap: Record<string, string> = {
    chrome: 'chrome',
    'google chrome': 'chrome',
    edge: 'msedge',
    notepad: 'notepad',
    vscode: 'Code',
    'vs code': 'Code',
    code: 'Code',
    spotify: 'Spotify',
    discord: 'Discord',
    calculator: 'CalculatorApp',
    calc: 'CalculatorApp',
    paint: 'mspaint',
  };
  const proc = processMap[clean.toLowerCase()] || clean;
  const res = await executePowerShell(
    `Stop-Process -Name '${proc.replace(/'/g, "''")}' -ErrorAction Stop`
  );
  return {
    ok: res.ok,
    message: res.ok ? `Closed ${appName}.` : `Could not close ${appName}: ${res.output}`,
  };
}

export async function openUrl(
  url: string
): Promise<{ ok: boolean; message: string }> {
  const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  await shell.openExternal(normalized);
  return { ok: true, message: `Opened ${normalized} in default browser.` };
}

export async function playOnYouTube(
  query: string
): Promise<{ ok: boolean; message: string }> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
  await shell.openExternal(url);
  return { ok: true, message: `Opened YouTube search for "${query.trim()}".` };
}

export async function setScreenBrightness(
  level: number
): Promise<{ ok: boolean; message: string }> {
  const pct = Math.max(5, Math.min(100, Math.round(level)));
  const res = await executePowerShell(
    `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, ${pct})`
  );
  return {
    ok: res.ok,
    message: res.ok
      ? `Laptop screen brightness set to ${pct}%.`
      : `Could not adjust brightness (external monitor or WMI restricted): ${res.output}`,
  };
}

export async function adjustScreenBrightness(
  delta: number
): Promise<{ ok: boolean; message: string }> {
  const script = `
$cur = (Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightness).CurrentBrightness
$next = [Math]::Max(5, [Math]::Min(100, $cur + (${Math.round(delta)})))
(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, $next)
Write-Output $next
`;
  const res = await executePowerShell(script);
  return {
    ok: res.ok,
    message: res.ok
      ? `Screen brightness adjusted to ${res.output.trim()}%.`
      : `Brightness adjustment unavailable: ${res.output}`,
  };
}

export async function lockLaptop(): Promise<{ ok: boolean; message: string }> {
  const res = await executePowerShell('rundll32.exe user32.dll,LockWorkStation');
  return {
    ok: res.ok,
    message: res.ok ? 'Laptop screen locked.' : res.output,
  };
}

export async function mediaControl(
  action: 'play_pause' | 'next' | 'previous' | 'mute' | 'volume_up' | 'volume_down'
): Promise<{ ok: boolean; message: string }> {
  const keyMap: Record<typeof action, string> = {
    play_pause: '[char]179',
    next: '[char]176',
    previous: '[char]177',
    mute: '[char]173',
    volume_up: '[char]175',
    volume_down: '[char]174',
  };
  const repeats = action === 'volume_up' || action === 'volume_down' ? 5 : 1;
  const script = `
$wsh = New-Object -ComObject WScript.Shell
1..${repeats} | ForEach-Object { $wsh.SendKeys(${keyMap[action]}) }
`;
  const res = await executePowerShell(script);
  return {
    ok: res.ok,
    message: res.ok ? `Executed media action: ${action}.` : res.output,
  };
}

export function listDirectory(dirPath?: string): { ok: boolean; message: string } {
  const target = dirPath
    ? path.resolve(dirPath.replace(/^~/, os.homedir()))
    : os.homedir();
  try {
    const entries = fs.readdirSync(target, { withFileTypes: true }).slice(0, 60);
    const formatted = entries
      .map((e) => `${e.isDirectory() ? '[DIR] ' : '[FILE]'} ${e.name}`)
      .join('\n');
    return {
      ok: true,
      message: `Directory ${target} (${entries.length} items):\n${formatted}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot read directory ${target}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function readLocalFile(filePath: string): { ok: boolean; message: string } {
  const target = path.resolve(filePath.replace(/^~/, os.homedir()));
  try {
    const stat = fs.statSync(target);
    if (stat.size > 200_000) {
      return {
        ok: false,
        message: `File ${target} is too large (${Math.round(stat.size / 1024)} KB). Limit is 200 KB.`,
      };
    }
    const content = fs.readFileSync(target, 'utf-8');
    return { ok: true, message: content.slice(0, 8000) };
  } catch (err) {
    return {
      ok: false,
      message: `Cannot read file ${target}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function openPathInWindows(
  targetPath: string
): Promise<{ ok: boolean; message: string }> {
  const resolved = path.resolve(targetPath.replace(/^~/, os.homedir()));
  if (!fs.existsSync(resolved)) {
    return { ok: false, message: `File not found: ${resolved}` };
  }
  const errMsg = await shell.openPath(resolved);
  if (errMsg) return { ok: false, message: `Could not open file: ${errMsg}` };
  return { ok: true, message: `Opened ${path.basename(resolved)} on your laptop.` };
}

export function createNoteFile(
  filename: string,
  content: string
): { ok: boolean; message: string } {
  try {
    const notesDir = path.join(os.homedir(), 'Documents', 'Ganuu-AI-Notes');
    fs.mkdirSync(notesDir, { recursive: true });
    const safeName = filename.replace(/[<>:"/\\|?*]/g, '_');
    const fullPath = path.join(
      notesDir,
      safeName.endsWith('.md') || safeName.endsWith('.txt')
        ? safeName
        : `${safeName}.md`
    );
    fs.writeFileSync(fullPath, content, 'utf-8');
    return { ok: true, message: `Saved note to ${fullPath}` };
  } catch (err) {
    return {
      ok: false,
      message: `Failed to save note: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function getClipboardText(): string {
  return clipboard.readText() || '(Clipboard is empty)';
}

export function setClipboardText(text: string): { ok: boolean; message: string } {
  clipboard.writeText(text);
  return { ok: true, message: 'Copied text to Windows clipboard.' };
}

export async function capturePrimaryScreen(): Promise<ScreenCaptureResult> {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 1280, height: 720 },
  });

  if (!sources.length) {
    throw new Error('No display source available for screen capture.');
  }

  const primary = sources[0];
  const size = primary.thumbnail.getSize();
  const jpegBuffer = primary.thumbnail.toJPEG(78);
  const dataUrl = `data:image/jpeg;base64,${jpegBuffer.toString('base64')}`;

  return {
    dataUrl,
    width: size.width,
    height: size.height,
    sourceName: primary.name || 'Primary Display',
  };
}
