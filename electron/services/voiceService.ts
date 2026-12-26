import { app } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ProtocolMode } from '../../shared/types';
import { storage } from './storage';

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

function runPythonJson(
  scriptName: string,
  args: string[],
  inputPayload: Record<string, unknown>,
  timeoutMs = 25000
): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const scriptPath = resolveScriptPath(scriptName);
    const child = spawn('python', [scriptPath, ...args], {
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        resolve({ ok: false, error: 'Voice helper timed out.' });
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, error: err.message });
      }
    });

    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const lastLine = stdout.trim().split('\n').pop() || '';
      try {
        resolve(JSON.parse(lastLine));
      } catch {
        resolve({
          ok: false,
          error: stderr.trim() || stdout.trim() || 'Failed to parse voice helper output.',
        });
      }
    });

    try {
      child.stdin.write(JSON.stringify(inputPayload));
      child.stdin.end();
    } catch {
      // Ignore stdin error
    }
  });
}

export async function synthesizeNeuralSpeech(
  text: string,
  protocol: ProtocolMode
): Promise<{ ok: boolean; audioDataUrl?: string; engine?: string; error?: string }> {
  const cleanText = text
    .replace(/```[\s\S]*?```/g, ' Code snippet shown on your HUD. ')
    .replace(/https?:\/\/\S+/g, ' link ')
    .replace(/[*_`#>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);

  if (!cleanText) return { ok: false, error: 'Empty text' };

  const tmpDir = path.join(os.tmpdir(), 'ganuu-ai-audio');
  fs.mkdirSync(tmpDir, { recursive: true });
  const outPath = path.join(tmpDir, `tts-${crypto.randomUUID().slice(0, 8)}.mp3`);

  const settings = storage.getSettings();
  const res = await runPythonJson(
    'voice_helper.py',
    ['tts'],
    {
      text: cleanText,
      protocol,
      outPath,
      voice: settings.neuralVoiceName || '',
    },
    22000
  );

  if (res.ok && typeof res.path === 'string' && fs.existsSync(res.path)) {
    try {
      const buf = fs.readFileSync(res.path);
      const mime = typeof res.mime === 'string' ? res.mime : 'audio/mpeg';
      const audioDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
      fs.unlink(res.path, () => {});
      return {
        ok: true,
        audioDataUrl,
        engine: String(res.engine || 'edge-tts'),
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return { ok: false, error: String(res.error || 'Neural TTS failed') };
}

async function transcribeWithGemini(
  base64Wav: string,
  apiKey: string,
  model: string
): Promise<string | null> {
  const modelsToTry = Array.from(
    new Set([
      model || 'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-flash-latest',
      'gemini-3-flash-preview',
    ])
  );

  for (const m of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Transcribe the exact spoken words from this audio clip. Return ONLY the plain transcript text with no quotes or commentary. If there is only silence or background noise, return an empty string.',
                },
                {
                  inlineData: { mimeType: 'audio/wav', data: base64Wav },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.0,
            maxOutputTokens: 200,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 404) continue;
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts || [];
      const text = parts
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join(' ')
        .trim();
      return text;
    } catch {
      return null;
    }
  }
  return null;
}

export async function transcribeAudioWav(
  wavBase64: string
): Promise<{ ok: boolean; text: string; engine?: string; error?: string }> {
  const cleanB64 = wavBase64.replace(/^data:[^;]+;base64,/, '');
  if (!cleanB64 || cleanB64.length < 100) {
    return { ok: true, text: '' };
  }

  const settings = storage.getSettings();

  // 1. If Gemini API key is configured, Gemini multimodal audio transcription is super accurate & fast
  if (settings.apiKey.trim() && settings.provider === 'gemini') {
    const geminiText = await transcribeWithGemini(
      cleanB64,
      settings.apiKey.trim(),
      settings.model
    );
    if (geminiText !== null) {
      return { ok: true, text: geminiText, engine: 'gemini-audio' };
    }
  }

  // 2. Zero-API-key free speech recognition via Python SpeechRecognition
  const tmpDir = path.join(os.tmpdir(), 'ganuu-ai-audio');
  fs.mkdirSync(tmpDir, { recursive: true });
  const wavPath = path.join(tmpDir, `stt-${crypto.randomUUID().slice(0, 8)}.wav`);

  try {
    fs.writeFileSync(wavPath, Buffer.from(cleanB64, 'base64'));
    const res = await runPythonJson(
      'voice_helper.py',
      ['stt'],
      { wavPath, lang: 'en-US' },
      18000
    );
    fs.unlink(wavPath, () => {});
    if (res.ok) {
      return {
        ok: true,
        text: String(res.text || '').trim(),
        engine: String(res.engine || 'google-free-stt'),
      };
    }
    return {
      ok: false,
      text: '',
      error: String(res.error || 'Speech transcription failed'),
    };
  } catch (err) {
    fs.unlink(wavPath, () => {});
    return {
      ok: false,
      text: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
