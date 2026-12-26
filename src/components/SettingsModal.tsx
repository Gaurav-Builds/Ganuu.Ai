import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Save,
  Shield,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { AIProvider, AppSettings } from '../../shared/types';

interface SettingsModalProps {
  settings: AppSettings;
  voices: SpeechSynthesisVoice[];
  onSave: (partial: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

const MODEL_PRESETS: Record<AIProvider, string[]> = {
  gemini: [
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-3-flash-preview',
    'gemini-3.1-pro-preview',
  ],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
  custom: ['llama-3.3-70b-versatile', 'qwen2.5:latest', 'gpt-4o-mini'],
};

const NEURAL_VOICES = [
  { value: '', label: 'Auto per Mode (British Ryan for Nano Mode · Christopher for Ultra Mode)' },
  { value: 'en-GB-RyanNeural', label: 'Ryan — British Male (Nano Mode Style)' },
  { value: 'en-US-ChristopherNeural', label: 'Christopher — Deep Male (Ultra Mode Style)' },
  { value: 'en-IN-PrabhatNeural', label: 'Prabhat — Indian English Male' },
  { value: 'en-IN-NeerjaNeural', label: 'Neerja — Indian English Female' },
  { value: 'en-GB-SoniaNeural', label: 'Sonia — British Female' },
  { value: 'en-US-AndrewNeural', label: 'Andrew — Natural US Male' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const [wakeText, setWakeText] = useState(settings.wakeWords.join(', '));
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.ganuu.testAIConnection({
        provider: form.provider,
        apiKey: form.apiKey,
        model: form.model,
        customBaseUrl: form.customBaseUrl,
      });
      if (res.ok && res.resolvedModel) {
        setForm((prev) => ({ ...prev, model: res.resolvedModel! }));
      }
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleProviderChange = (provider: AIProvider) => {
    setForm((prev) => ({
      ...prev,
      provider,
      model: MODEL_PRESETS[provider][0],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const wakeWords = wakeText
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean);
      await onSave({
        ...form,
        wakeWords: wakeWords.length ? wakeWords : ['ganuu', 'jarvis', 'ultron'],
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="hud-panel-header">
          <span className="hud-panel-title">
            <Sliders size={14} /> Neural Core Configuration
          </span>
          <button className="hud-icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          style={{
            padding: 16,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">AI Cloud Provider</label>
              <select
                className="hud-select"
                value={form.provider}
                onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
              >
                <option value="gemini">Google Gemini (Recommended · Vision + Voice + Tools)</option>
                <option value="openai">OpenAI (GPT-4o / 4o-mini)</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="custom">Custom OpenAI-Compatible (Groq / OpenRouter / Ollama)</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Model ID</label>
              <input
                className="hud-input"
                style={{ padding: '8px 10px', fontSize: 13.5 }}
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                list="model-presets"
              />
              <datalist id="model-presets">
                {MODEL_PRESETS[form.provider].map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            <div className="form-field full">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <label className="form-label">
                  {form.provider === 'gemini'
                    ? 'Google Gemini API Key (Powers Chat, Voice & Vision)'
                    : 'API Key'}
                </label>
                {form.provider === 'gemini' && (
                  <button
                    type="button"
                    className="quick-btn"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() =>
                      void window.ganuu.quickAction(
                        'open-url',
                        'https://aistudio.google.com/apikey'
                      )
                    }
                  >
                    <ExternalLink size={11} color="var(--accent)" /> Get Free Gemini Key
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  className="hud-input font-mono"
                  style={{ padding: '8px 10px', fontSize: 12.5 }}
                  placeholder={
                    form.provider === 'gemini'
                      ? 'Paste Gemini AI Studio (AIza...) or Vertex Express (AQ....) key'
                      : form.provider === 'anthropic'
                        ? 'sk-ant-...'
                        : 'sk-...'
                  }
                  value={form.apiKey}
                  onChange={(e) => {
                    setForm({ ...form, apiKey: e.target.value });
                    setTestResult(null);
                  }}
                />
                <button
                  type="button"
                  className="hud-icon-btn"
                  style={{
                    border: '1px solid var(--accent-border)',
                    width: 38,
                    height: 38,
                  }}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
                <button
                  type="button"
                  className="hud-btn secondary"
                  style={{ padding: '0 12px', whiteSpace: 'nowrap' }}
                  disabled={testing || !form.apiKey.trim()}
                  onClick={() => void handleTestConnection()}
                >
                  <Sparkles size={13} /> {testing ? 'Testing...' : 'Test API'}
                </button>
              </div>
              {testResult && (
                <div
                  className="font-mono"
                  style={{
                    marginTop: 4,
                    padding: '6px 9px',
                    borderRadius: 7,
                    fontSize: 11.5,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    color: testResult.ok ? 'var(--success)' : 'var(--danger)',
                    background: 'rgba(0,0,0,0.38)',
                    border: `1px solid ${testResult.ok ? 'var(--success)' : 'var(--danger)'}`,
                  }}
                >
                  {testResult.ok && <CheckCircle2 size={13} />}
                  <span>
                    {testResult.message}
                    {testResult.latencyMs ? ` (${testResult.latencyMs}ms)` : ''}
                  </span>
                </div>
              )}
            </div>

            {form.provider === 'custom' && (
              <div className="form-field full">
                <label className="form-label">Custom Base URL</label>
                <input
                  className="hud-input font-mono"
                  style={{ padding: '8px 10px', fontSize: 12.5 }}
                  placeholder="https://api.groq.com/openai/v1 or http://localhost:11434/v1"
                  value={form.customBaseUrl}
                  onChange={(e) =>
                    setForm({ ...form, customBaseUrl: e.target.value })
                  }
                />
              </div>
            )}

            <div className="form-field">
              <label className="form-label">Assistant Callsign</label>
              <input
                className="hud-input"
                style={{ padding: '8px 10px', fontSize: 13.5 }}
                value={form.assistantName}
                onChange={(e) =>
                  setForm({ ...form, assistantName: e.target.value })
                }
              />
            </div>

            <div className="form-field">
              <label className="form-label">Address User As</label>
              <input
                className="hud-input"
                style={{ padding: '8px 10px', fontSize: 13.5 }}
                value={form.userName}
                onChange={(e) => setForm({ ...form, userName: e.target.value })}
              />
            </div>

            <div className="form-field full">
              <label className="form-label">Neural Voice Profile (Edge Neural TTS)</label>
              <select
                className="hud-select"
                value={form.neuralVoiceName || ''}
                onChange={(e) =>
                  setForm({ ...form, neuralVoiceName: e.target.value })
                }
              >
                {NEURAL_VOICES.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">Default Weather City</label>
              <input
                className="hud-input"
                style={{ padding: '8px 10px', fontSize: 13.5 }}
                value={form.defaultCity}
                onChange={(e) =>
                  setForm({ ...form, defaultCity: e.target.value })
                }
              />
            </div>

            <div className="form-field">
              <label className="form-label">Wake Words (comma-separated)</label>
              <input
                className="hud-input"
                style={{ padding: '8px 10px', fontSize: 13.5 }}
                value={wakeText}
                onChange={(e) => setWakeText(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Home Assistant URL (Optional Real IoT)</label>
              <input
                className="hud-input font-mono"
                style={{ padding: '8px 10px', fontSize: 12 }}
                placeholder="http://homeassistant.local:8123"
                value={form.homeAssistantUrl || ''}
                onChange={(e) =>
                  setForm({ ...form, homeAssistantUrl: e.target.value })
                }
              />
            </div>

            <div className="form-field">
              <label className="form-label">Home Assistant Long-Lived Token</label>
              <input
                type="password"
                className="hud-input font-mono"
                style={{ padding: '8px 10px', fontSize: 12 }}
                placeholder="eyJ..."
                value={form.homeAssistantToken || ''}
                onChange={(e) =>
                  setForm({ ...form, homeAssistantToken: e.target.value })
                }
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="toggle-row">
              <span>Voice Replies (Neural Nano / Ultra Speech Output)</span>
              <input
                type="checkbox"
                checked={form.voiceEnabled}
                onChange={(e) =>
                  setForm({ ...form, voiceEnabled: e.target.checked })
                }
              />
            </label>
            <label className="toggle-row">
              <span>Hands-Free Wake Word Listening (&quot;Ganuu / Jarvis / Ultron&quot;)</span>
              <input
                type="checkbox"
                checked={form.wakeWordEnabled}
                onChange={(e) =>
                  setForm({ ...form, wakeWordEnabled: e.target.checked })
                }
              />
            </label>
            <label className="toggle-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Shield size={14} color="var(--secondary)" />
                Safe Command Gate (Confirm before mutating PowerShell commands)
              </span>
              <input
                type="checkbox"
                checked={form.safeCommandMode}
                onChange={(e) =>
                  setForm({ ...form, safeCommandMode: e.target.checked })
                }
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="hud-btn danger" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="hud-btn" disabled={saving}>
              <Save size={13} /> {saving ? 'Saving...' : 'Apply Core Config'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
