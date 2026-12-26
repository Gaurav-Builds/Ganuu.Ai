import crypto from 'node:crypto';
import type { SmartDevice, SmartDevicePatch } from '../../shared/types';
import { storage } from './storage';

export const DEFAULT_SMART_DEVICES: SmartDevice[] = [
  {
    id: 'home-light-living',
    name: 'Living Room Light',
    room: 'Living Room',
    type: 'light',
    isOn: true,
    brightness: 80,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-light-bedroom',
    name: 'Bedroom Light',
    room: 'Bedroom',
    type: 'light',
    isOn: false,
    brightness: 65,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-light-desk',
    name: 'Desk Lamp',
    room: 'Workspace',
    type: 'light',
    isOn: true,
    brightness: 90,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-fan-ceiling',
    name: 'Ceiling Fan',
    room: 'Bedroom',
    type: 'fan',
    isOn: true,
    speed: 3,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-ac-main',
    name: 'Air Conditioner',
    room: 'Bedroom',
    type: 'ac',
    isOn: false,
    temperature: 23,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-tv-living',
    name: 'Smart TV',
    room: 'Living Room',
    type: 'tv',
    isOn: false,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-app-coffee',
    name: 'Coffee Maker',
    room: 'Kitchen',
    type: 'appliance',
    isOn: false,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
  {
    id: 'home-plug-geyser',
    name: 'Water Geyser',
    room: 'Bathroom',
    type: 'plug',
    isOn: false,
    integration: 'virtual',
    lastUpdated: Date.now(),
  },
];

async function dispatchRealIoT(
  device: SmartDevice,
  patch: SmartDevicePatch
): Promise<string | null> {
  const settings = storage.getSettings();

  // 1. Direct ESP32 / Tasmota / Local Wi-Fi Relay Webhook
  if (device.integration === 'webhook') {
    const targetUrl =
      patch.isOn === true
        ? device.onUrl
        : patch.isOn === false
          ? device.offUrl
          : device.isOn
            ? device.onUrl
            : device.offUrl;
    if (targetUrl) {
      try {
        const res = await fetch(targetUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        return res.ok
          ? `Hardware signal sent to ${targetUrl}`
          : `Hardware webhook HTTP ${res.status}`;
      } catch (err) {
        return `Hardware unreachable (${err instanceof Error ? err.message : String(err)}) — updated local state`;
      }
    }
  }

  // 2. Home Assistant REST API Integration
  if (
    device.integration === 'home_assistant' &&
    settings.homeAssistantUrl &&
    settings.homeAssistantToken &&
    device.entityId
  ) {
    const base = settings.homeAssistantUrl.replace(/\/+$/, '');
    const domain = device.entityId.split('.')[0] || 'homeassistant';
    const service =
      patch.isOn === true
        ? 'turn_on'
        : patch.isOn === false
          ? 'turn_off'
          : 'turn_on';
    const body: Record<string, unknown> = { entity_id: device.entityId };
    if (typeof patch.brightness === 'number' && domain === 'light') {
      body.brightness_pct = patch.brightness;
    }
    if (typeof patch.speed === 'number' && domain === 'fan') {
      body.percentage = Math.min(100, Math.max(0, patch.speed * 20));
    }
    if (typeof patch.temperature === 'number' && domain === 'climate') {
      body.temperature = patch.temperature;
    }

    try {
      const res = await fetch(`${base}/api/services/${domain}/${service}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.homeAssistantToken}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(6000),
      });
      return res.ok
        ? `Home Assistant ${device.entityId} updated`
        : `Home Assistant error (${res.status})`;
    } catch (err) {
      return `Home Assistant unreachable (${err instanceof Error ? err.message : String(err)})`;
    }
  }

  return null;
}

export function getSmartDevices(): SmartDevice[] {
  return storage.getSmartDevices();
}

export function addSmartDevice(
  device: Omit<SmartDevice, 'id' | 'lastUpdated'>
): SmartDevice[] {
  const newDev: SmartDevice = {
    ...device,
    id: `home-${crypto.randomUUID().slice(0, 8)}`,
    lastUpdated: Date.now(),
  };
  return storage.addSmartDevice(newDev);
}

export function deleteSmartDevice(id: string): SmartDevice[] {
  return storage.deleteSmartDevice(id);
}

export async function controlSmartDevice(
  deviceIdOrName: string,
  patch: SmartDevicePatch
): Promise<{ ok: boolean; message: string; devices: SmartDevice[] }> {
  const devices = storage.getSmartDevices();
  const query = deviceIdOrName.toLowerCase().trim();

  // Support group commands like "all lights", "all fans", "all appliances", "everything"
  let targets: SmartDevice[] = [];
  if (/\b(all|every)\s+lights?\b/.test(query)) {
    targets = devices.filter((d) => d.type === 'light');
  } else if (/\b(all|every)\s+fans?\b/.test(query)) {
    targets = devices.filter((d) => d.type === 'fan');
  } else if (/\b(all|everything|all devices|all appliances)\b/.test(query)) {
    targets = devices;
  } else {
    const exact = devices.find(
      (d) => d.id.toLowerCase() === query || d.name.toLowerCase() === query
    );
    if (exact) {
      targets = [exact];
    } else {
      // Fuzzy match by room + name + type tokens
      const tokens = query
        .replace(/\b(the|my|please|turn|switch|set|to|on|off)\b/g, '')
        .split(/\s+/)
        .filter((t) => t.length > 1);
      targets = devices.filter((d) => {
        const hay = `${d.name} ${d.room} ${d.type}`.toLowerCase();
        return tokens.length > 0 && tokens.every((tok) => hay.includes(tok));
      });
      if (targets.length === 0) {
        // Fallback: any device matching at least one strong keyword (light, fan, ac, tv, coffee, lamp, geyser)
        targets = devices.filter((d) => {
          const hay = `${d.name} ${d.room} ${d.type}`.toLowerCase();
          return tokens.some((tok) => hay.includes(tok));
        });
      }
    }
  }

  if (targets.length === 0) {
    return {
      ok: false,
      message: `No smart home device matched "${deviceIdOrName}". Available: ${devices.map((d) => d.name).join(', ')}.`,
      devices,
    };
  }

  const results: string[] = [];
  const updatedAll = [...devices];

  for (const target of targets) {
    const idx = updatedAll.findIndex((d) => d.id === target.id);
    if (idx < 0) continue;

    const next: SmartDevice = {
      ...updatedAll[idx],
      isOn: typeof patch.isOn === 'boolean' ? patch.isOn : updatedAll[idx].isOn,
      brightness:
        typeof patch.brightness === 'number'
          ? Math.max(0, Math.min(100, Math.round(patch.brightness)))
          : updatedAll[idx].brightness,
      speed:
        typeof patch.speed === 'number'
          ? Math.max(1, Math.min(5, Math.round(patch.speed)))
          : updatedAll[idx].speed,
      temperature:
        typeof patch.temperature === 'number'
          ? Math.max(16, Math.min(30, Math.round(patch.temperature)))
          : updatedAll[idx].temperature,
      lastUpdated: Date.now(),
    };

    // If user changed brightness/speed/temp without explicitly setting isOn=false, turn it ON
    if (
      patch.isOn === undefined &&
      (patch.brightness !== undefined ||
        patch.speed !== undefined ||
        patch.temperature !== undefined)
    ) {
      next.isOn = true;
    }

    updatedAll[idx] = next;
    const hwNote = await dispatchRealIoT(next, patch);

    const details: string[] = [next.isOn ? 'ON' : 'OFF'];
    if (next.type === 'light' && next.isOn && next.brightness !== undefined) {
      details.push(`${next.brightness}% brightness`);
    }
    if (next.type === 'fan' && next.isOn && next.speed !== undefined) {
      details.push(`speed ${next.speed}/5`);
    }
    if (next.type === 'ac' && next.isOn && next.temperature !== undefined) {
      details.push(`${next.temperature}°C`);
    }
    results.push(`${next.name}: ${details.join(', ')}${hwNote ? ` (${hwNote})` : ''}`);
  }

  const saved = storage.saveSmartDevices(updatedAll);
  return {
    ok: true,
    message: results.join(' | '),
    devices: saved,
  };
}

export async function runSmartScene(
  scene: 'movie' | 'work' | 'goodnight' | 'all_on' | 'all_off'
): Promise<{ ok: boolean; message: string; devices: SmartDevice[] }> {
  const devices = storage.getSmartDevices();
  const next = devices.map((d) => {
    const copy = { ...d, lastUpdated: Date.now() };
    if (scene === 'all_off') {
      copy.isOn = false;
    } else if (scene === 'all_on') {
      copy.isOn = true;
    } else if (scene === 'goodnight') {
      if (copy.type === 'light' || copy.type === 'tv' || copy.type === 'appliance') {
        copy.isOn = false;
      } else if (copy.type === 'fan') {
        copy.isOn = true;
        copy.speed = 2;
      } else if (copy.type === 'ac') {
        copy.isOn = true;
        copy.temperature = 24;
      }
    } else if (scene === 'movie') {
      if (copy.type === 'tv') copy.isOn = true;
      else if (copy.type === 'light') {
        copy.isOn = copy.room.toLowerCase().includes('living');
        copy.brightness = 18;
      } else if (copy.type === 'ac') {
        copy.isOn = true;
        copy.temperature = 22;
      }
    } else if (scene === 'work') {
      if (copy.name.toLowerCase().includes('desk') || copy.room === 'Workspace') {
        copy.isOn = true;
        copy.brightness = 95;
      } else if (copy.type === 'fan') {
        copy.isOn = true;
        copy.speed = 3;
      } else if (copy.type === 'tv') {
        copy.isOn = false;
      }
    }
    return copy;
  });

  for (const dev of next) {
    await dispatchRealIoT(dev, {
      isOn: dev.isOn,
      brightness: dev.brightness,
      speed: dev.speed,
      temperature: dev.temperature,
    });
  }

  const saved = storage.saveSmartDevices(next);
  const labels: Record<typeof scene, string> = {
    movie: 'Movie Mode activated — TV powered on, ambient lights dimmed, AC cooled to 22°C.',
    work: 'Work Mode activated — Desk lamp at 95%, ceiling fan at speed 3, TV off.',
    goodnight: 'Good Night Protocol activated — lights and TV off, bedroom climate set for rest.',
    all_on: 'All home lights, fans, and appliances powered ON.',
    all_off: 'All smart home devices powered OFF.',
  };

  return { ok: true, message: labels[scene], devices: saved };
}
