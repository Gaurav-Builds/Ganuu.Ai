import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SystemTelemetry } from '../../shared/types';

const execFileAsync = promisify(execFile);

interface CpuSnapshot {
  idle: number;
  total: number;
}

interface SlowMetricsCache {
  diskUsedGb: number;
  diskTotalGb: number;
  diskUsage: number;
  batteryPercent: number | null;
  isCharging: boolean;
  topProcesses: Array<{ name: string; cpu: number; memMb: number }>;
  fetchedAt: number;
}

let prevCpu: CpuSnapshot | null = null;
let slowCache: SlowMetricsCache = {
  diskUsedGb: 0,
  diskTotalGb: 0,
  diskUsage: 0,
  batteryPercent: null,
  isCharging: false,
  topProcesses: [],
  fetchedAt: 0,
};
let slowFetchInFlight = false;

function readCpuTimes(): CpuSnapshot {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return { idle, total };
}

function getCpuPercent(): number {
  const current = readCpuTimes();
  if (!prevCpu) {
    prevCpu = current;
    return 12;
  }
  const idleDiff = current.idle - prevCpu.idle;
  const totalDiff = current.total - prevCpu.total;
  prevCpu = current;
  if (totalDiff <= 0) return 0;
  const usage = ((totalDiff - idleDiff) / totalDiff) * 100;
  return Math.max(0, Math.min(100, Math.round(usage)));
}

function hasNetworkInterface(): boolean {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (!addr.internal && addr.family === 'IPv4') return true;
    }
  }
  return false;
}

async function refreshSlowWindowsMetrics(): Promise<void> {
  if (slowFetchInFlight || process.platform !== 'win32') return;
  slowFetchInFlight = true;

  const psScript = `
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object Size, FreeSpace
$batt = Get-CimInstance Win32_Battery | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus
$procs = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 ProcessName, CPU, @{Name='MemMb';Expression={[math]::Round($_.WorkingSet64 / 1MB, 1)}}
[PSCustomObject]@{
  diskSize = if ($disk) { [double]$disk.Size } else { 0 }
  diskFree = if ($disk) { [double]$disk.FreeSpace } else { 0 }
  battPct = if ($batt) { [int]$batt.EstimatedChargeRemaining } else { $null }
  battStatus = if ($batt) { [int]$batt.BatteryStatus } else { 0 }
  procs = @($procs | ForEach-Object { @{ name = $_.ProcessName; cpu = if ($_.CPU) { [math]::Round($_.CPU, 1) } else { 0 }; memMb = $_.MemMb } })
} | ConvertTo-Json -Compress -Depth 3
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 5000, windowsHide: true }
    );

    const parsed = JSON.parse(stdout.trim());
    const totalGb = parsed.diskSize ? parsed.diskSize / 1024 ** 3 : 0;
    const freeGb = parsed.diskFree ? parsed.diskFree / 1024 ** 3 : 0;
    const usedGb = Math.max(0, totalGb - freeGb);
    const usage = totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0;

    slowCache = {
      diskUsedGb: Number(usedGb.toFixed(1)),
      diskTotalGb: Number(totalGb.toFixed(1)),
      diskUsage: usage,
      batteryPercent:
        typeof parsed.battPct === 'number' ? parsed.battPct : null,
      isCharging: parsed.battStatus === 2 || parsed.battStatus === 6,
      topProcesses: Array.isArray(parsed.procs) ? parsed.procs : [],
      fetchedAt: Date.now(),
    };
  } catch {
    slowCache.fetchedAt = Date.now();
  } finally {
    slowFetchInFlight = false;
  }
}

export async function getSystemTelemetry(): Promise<SystemTelemetry> {
  if (Date.now() - slowCache.fetchedAt > 9000) {
    void refreshSlowWindowsMetrics();
  }

  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memTotalGb = Number((totalMem / 1024 ** 3).toFixed(1));
  const memUsedGb = Number((usedMem / 1024 ** 3).toFixed(1));
  const memUsage = Math.round((usedMem / totalMem) * 100);

  return {
    cpuUsage: getCpuPercent(),
    cpuModel: cpus[0]?.model?.trim() || 'Unknown Processor',
    cpuCores: cpus.length,
    memUsedGb,
    memTotalGb,
    memUsage,
    diskUsedGb: slowCache.diskUsedGb,
    diskTotalGb: slowCache.diskTotalGb,
    diskUsage: slowCache.diskUsage,
    batteryPercent: slowCache.batteryPercent,
    isCharging: slowCache.isCharging,
    uptimeSeconds: Math.floor(os.uptime()),
    hostname: os.hostname(),
    platform: os.platform(),
    osRelease: os.release(),
    networkOnline: hasNetworkInterface(),
    topProcesses: slowCache.topProcesses,
    timestamp: Date.now(),
  };
}
