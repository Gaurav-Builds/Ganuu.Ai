import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

function getDotEnvCandidates(): string[] {
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '..', '.env'),
  ];
  try {
    candidates.push(path.join(app.getAppPath(), '.env'));
  } catch {
    // app may not be initialized in tests
  }
  return Array.from(new Set(candidates));
}

export function readDotEnvMap(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const envPath of getDotEnvCandidates()) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const content = fs.readFileSync(envPath, 'utf-8').replace(/^\uFEFF/, '');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1).trim();
        }
        if (val && val !== 'your_gemini_api_key_here') {
          result[key] = val;
        }
      }
      if (Object.keys(result).length > 0) break;
    } catch {
      // Ignore unreadable .env
    }
  }
  return result;
}

export function loadDotEnv(): void {
  const envMap = readDotEnvMap();
  for (const [k, v] of Object.entries(envMap)) {
    process.env[k] = v;
  }
}

export function saveGeminiKeyToDotEnv(apiKey: string, model: string): void {
  const envPath = path.join(__dirname, '..', '.env');
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) return;

  try {
    let lines: string[] = [];
    if (fs.existsSync(envPath)) {
      lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    }
    const setOrReplace = (k: string, v: string) => {
      const idx = lines.findIndex((l) => l.trim().startsWith(`${k}=`));
      if (idx >= 0) lines[idx] = `${k}=${v}`;
      else lines.push(`${k}=${v}`);
    };
    setOrReplace('GEMINI_API_KEY', trimmedKey);
    if (model.trim()) setOrReplace('GEMINI_MODEL', model.trim());
    fs.writeFileSync(
      envPath,
      lines.filter((l, i, arr) => i < arr.length - 1 || l !== '').join('\n') + '\n',
      'utf-8'
    );
    process.env.GEMINI_API_KEY = trimmedKey;
    if (model.trim()) process.env.GEMINI_MODEL = model.trim();
  } catch {
    // Ignore if workspace is read-only
  }
}
