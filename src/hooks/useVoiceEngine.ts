import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, ProtocolMode } from '../../shared/types';

interface UseVoiceEngineOptions {
  settings: AppSettings;
  protocol: ProtocolMode;
  onCommandTranscript: (transcript: string, forcedProtocol?: ProtocolMode) => void;
}

function encodeWavFromFloat32(samples: Float32Array, inputSampleRate: number): Blob {
  // Downsample to 16000 Hz mono for fast, crisp speech recognition
  const targetRate = 16000;
  let data = samples;
  if (inputSampleRate > targetRate) {
    const ratio = inputSampleRate / targetRate;
    const newLength = Math.floor(samples.length / ratio);
    const result = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      result[i] = samples[Math.floor(i * ratio)];
    }
    data = result;
  }

  const buffer = new ArrayBuffer(44 + data.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + data.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, data.length * 2, true);

  let offset = 44;
  for (let i = 0; i < data.length; i++) {
    const clamped = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function useVoiceEngine({
  settings,
  protocol,
  onCommandTranscript,
}: UseVoiceEngineOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isWakeListening, setIsWakeListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [audioEnergy, setAudioEnergy] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speechSupported] = useState(true);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const speakSeqRef = useRef<number>(0);
  const protocolRef = useRef<ProtocolMode>(protocol);
  const speakEnergyTimerRef = useRef<number | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const recordingRef = useRef(false);
  const wakeActiveRef = useRef(false);
  const wakeSpeakingRef = useRef(false);
  const speechDetectedAtRef = useRef<number>(0);
  const lastSoundAtRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);
  const isSpeakingRef = useRef(false);
  const isTranscribingRef = useRef(false);

  const onCommandRef = useRef(onCommandTranscript);
  useEffect(() => {
    onCommandRef.current = onCommandTranscript;
  }, [onCommandTranscript]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    protocolRef.current = protocol;
  }, [protocol]);

  useEffect(() => {
    const loadVoices = () => {
      setVoices(window.speechSynthesis?.getVoices?.() || []);
    };
    loadVoices();
    if (window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    // Invalidate every in-flight async speech synthesis request immediately
    speakSeqRef.current += 1;
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    if (speakEnergyTimerRef.current) {
      window.clearInterval(speakEnergyTimerRef.current);
      speakEnergyTimerRef.current = null;
    }
    setAudioEnergy(0);
  }, []);

  const speakWithBrowserFallback = useCallback(
    (text: string, activeProto: ProtocolMode, expectedSeq: number) => {
      if (speakSeqRef.current !== expectedSeq) return;
      if (!window.speechSynthesis) return;
      const cleanText = text
        .replace(/```[\s\S]*?```/g, ' Code shown on HUD. ')
        .replace(/[*_`#>-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleanText) return;

      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      const available = window.speechSynthesis.getVoices();
      let chosen = available.find((v) => v.name === settings.voiceName);
      if (!chosen && available.length > 0) {
        chosen =
          available.find((v) =>
            activeProto === 'jarvis'
              ? /George|Ryan|Daniel|en-GB/i.test(v.name + ' ' + v.lang)
              : /David|Mark|Guy|en-US/i.test(v.name + ' ' + v.lang)
          ) || available[0];
      }
      if (chosen) utter.voice = chosen;
      utter.rate = settings.voiceRate || 1.04;
      utter.pitch = activeProto === 'ultron' ? 0.78 : settings.voicePitch || 0.96;

      utter.onstart = () => {
        if (speakSeqRef.current !== expectedSeq) {
          window.speechSynthesis.cancel();
          return;
        }
        setIsSpeaking(true);
        if (speakEnergyTimerRef.current) window.clearInterval(speakEnergyTimerRef.current);
        speakEnergyTimerRef.current = window.setInterval(() => {
          setAudioEnergy(0.28 + Math.random() * 0.6);
        }, 70);
      };
      const done = () => {
        if (speakSeqRef.current !== expectedSeq) return;
        setIsSpeaking(false);
        if (speakEnergyTimerRef.current) {
          window.clearInterval(speakEnergyTimerRef.current);
          speakEnergyTimerRef.current = null;
        }
        setAudioEnergy(0);
      };
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
    },
    [settings.voiceName, settings.voicePitch, settings.voiceRate]
  );

  const speak = useCallback(
    (text: string, overrideProtocol?: ProtocolMode) => {
      if (!settings.voiceEnabled || !text.trim()) return;
      const activeProto = overrideProtocol || protocolRef.current;

      // Hard-stop any currently playing or in-flight speech before starting the new voice
      stopSpeaking();
      const mySeq = speakSeqRef.current;

      const api = window.ganuu;
      if (api?.synthesizeSpeech) {
        setIsSpeaking(true);
        void api
          .synthesizeSpeech(text, activeProto)
          .then((res) => {
            // Discard stale audio if mode changed or another speech request took over
            if (speakSeqRef.current !== mySeq) return;
            if (protocolRef.current !== activeProto && !overrideProtocol) return;

            if (res.ok && res.audioDataUrl) {
              // Ensure absolute single-channel playback
              if (audioElRef.current) {
                audioElRef.current.pause();
                audioElRef.current.src = '';
              }
              window.speechSynthesis?.cancel();

              const audio = new Audio(res.audioDataUrl);
              audioElRef.current = audio;

              if (speakEnergyTimerRef.current) {
                window.clearInterval(speakEnergyTimerRef.current);
              }
              speakEnergyTimerRef.current = window.setInterval(() => {
                setAudioEnergy(0.25 + Math.random() * 0.68);
              }, 65);

              const finish = () => {
                if (speakSeqRef.current !== mySeq) return;
                setIsSpeaking(false);
                if (speakEnergyTimerRef.current) {
                  window.clearInterval(speakEnergyTimerRef.current);
                  speakEnergyTimerRef.current = null;
                }
                setAudioEnergy(0);
              };

              audio.onended = finish;
              audio.onerror = () => {
                if (speakSeqRef.current !== mySeq) return;
                finish();
                speakWithBrowserFallback(text, activeProto, mySeq);
              };

              void audio.play().catch(() => {
                if (speakSeqRef.current !== mySeq) return;
                finish();
                speakWithBrowserFallback(text, activeProto, mySeq);
              });
            } else {
              if (speakSeqRef.current !== mySeq) return;
              setIsSpeaking(false);
              speakWithBrowserFallback(text, activeProto, mySeq);
            }
          })
          .catch(() => {
            if (speakSeqRef.current !== mySeq) return;
            setIsSpeaking(false);
            speakWithBrowserFallback(text, activeProto, mySeq);
          });
      } else {
        speakWithBrowserFallback(text, activeProto, mySeq);
      }
    },
    [settings.voiceEnabled, speakWithBrowserFallback, stopSpeaking]
  );

  const releaseMic = useCallback(() => {
    recordingRef.current = false;
    wakeActiveRef.current = false;
    wakeSpeakingRef.current = false;
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    chunksRef.current = [];
    setAudioEnergy(0);
  }, []);

  const flushAndTranscribe = useCallback(
    async (
      chunks: Float32Array[],
      sampleRate: number,
      requireWakeWord: boolean
    ) => {
      if (isTranscribingRef.current || chunks.length === 0) return;
      const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
      if (totalLen < sampleRate * 0.35) {
        setInterimText('');
        return;
      }

      isTranscribingRef.current = true;
      setInterimText('Processing voice command...');

      try {
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        const wavBlob = encodeWavFromFloat32(merged, sampleRate);
        const b64 = await blobToBase64(wavBlob);
        const res = await window.ganuu.transcribeAudio(b64);

        if (!res.ok) {
          setInterimText(`Mic error: ${res.error || 'Could not transcribe audio'}`);
          setTimeout(() => setInterimText(''), 3500);
          return;
        }

        const transcript = (res.text || '').trim();
        if (!transcript) {
          setInterimText(requireWakeWord ? '' : 'No speech detected — try speaking closer to the mic');
          setTimeout(() => setInterimText(''), 2500);
          return;
        }

        if (requireWakeWord) {
          const lower = transcript.toLowerCase();
          const wakeList = settings.wakeWords.length
            ? settings.wakeWords
            : ['ganuu', 'jarvis', 'ultron'];
          const matched = wakeList.find((w) => lower.includes(w.toLowerCase()));
          if (!matched) {
            setInterimText('');
            return;
          }
          const idx = lower.indexOf(matched.toLowerCase());
          const stripped = transcript
            .slice(idx + matched.length)
            .replace(/^[\s,.:!?-]+/, '')
            .trim();
          const forcedProto: ProtocolMode | undefined =
            matched.toLowerCase() === 'ultron'
              ? 'ultron'
              : matched.toLowerCase() === 'jarvis'
                ? 'jarvis'
                : undefined;
          const cmd = stripped || 'Hello, are you online?';
          setInterimText(`» ${cmd}`);
          onCommandRef.current(cmd, forcedProto);
          setTimeout(() => setInterimText(''), 2000);
        } else {
          setInterimText(`» ${transcript}`);
          onCommandRef.current(transcript);
          setTimeout(() => setInterimText(''), 2000);
        }
      } catch (err) {
        setInterimText(
          `Voice fault: ${err instanceof Error ? err.message : String(err)}`
        );
        setTimeout(() => setInterimText(''), 3000);
      } finally {
        isTranscribingRef.current = false;
      }
    },
    [settings.wakeWords]
  );

  const stopCommandListening = useCallback(
    async (sendRecorded: boolean) => {
      if (!recordingRef.current) return;
      const capturedChunks = [...chunksRef.current];
      const sr = audioCtxRef.current?.sampleRate || 44100;
      releaseMic();
      setIsListening(false);
      if (sendRecorded && capturedChunks.length > 0) {
        await flushAndTranscribe(capturedChunks, sr, false);
      } else {
        setInterimText('');
      }
    },
    [flushAndTranscribe, releaseMic]
  );

  const startCommandListening = useCallback(async () => {
    stopSpeaking();
    releaseMic();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      chunksRef.current = [];
      recordingRef.current = true;
      startedAtRef.current = Date.now();
      speechDetectedAtRef.current = 0;
      lastSoundAtRef.current = Date.now();

      setIsListening(true);
      setIsWakeListening(false);
      setInterimText('Listening... speak now (auto-sends on pause)');

      processor.onaudioprocess = (ev) => {
        if (!recordingRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        chunksRef.current.push(new Float32Array(input));

        // Calculate RMS energy
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        const rms = Math.sqrt(sumSq / input.length);
        setAudioEnergy(Math.min(1, rms * 10));

        const now = Date.now();
        const VOICE_THRESHOLD = 0.018;
        if (rms > VOICE_THRESHOLD) {
          if (!speechDetectedAtRef.current) speechDetectedAtRef.current = now;
          lastSoundAtRef.current = now;
        }

        // Auto-stop after 1.35s of silence once speech started, or after 9s max
        const spokenFor = speechDetectedAtRef.current
          ? now - speechDetectedAtRef.current
          : 0;
        const silentFor = now - lastSoundAtRef.current;
        const elapsed = now - startedAtRef.current;

        if (
          (speechDetectedAtRef.current > 0 && spokenFor > 450 && silentFor > 1350) ||
          elapsed > 9500
        ) {
          void stopCommandListening(true);
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch {
      setInterimText('Microphone permission denied or no mic detected.');
      setIsListening(false);
      setTimeout(() => setInterimText(''), 3500);
    }
  }, [releaseMic, stopCommandListening, stopSpeaking]);

  const startWakeWordLoop = useCallback(async () => {
    releaseMic();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      wakeActiveRef.current = true;
      wakeSpeakingRef.current = false;
      chunksRef.current = [];
      setIsWakeListening(true);
      setIsListening(false);

      processor.onaudioprocess = (ev) => {
        if (!wakeActiveRef.current || isSpeakingRef.current || isTranscribingRef.current) {
          return;
        }
        const input = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        const rms = Math.sqrt(sumSq / input.length);
        setAudioEnergy(Math.min(0.6, rms * 6));

        const now = Date.now();
        if (rms > 0.024) {
          if (!wakeSpeakingRef.current) {
            wakeSpeakingRef.current = true;
            chunksRef.current = [];
            speechDetectedAtRef.current = now;
          }
          lastSoundAtRef.current = now;
        }

        if (wakeSpeakingRef.current) {
          chunksRef.current.push(new Float32Array(input));
          const silentFor = now - lastSoundAtRef.current;
          const dur = now - speechDetectedAtRef.current;
          if ((dur > 600 && silentFor > 1100) || dur > 6500) {
            wakeSpeakingRef.current = false;
            const clip = [...chunksRef.current];
            chunksRef.current = [];
            void flushAndTranscribe(clip, ctx.sampleRate, true);
          }
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch {
      setIsWakeListening(false);
    }
  }, [flushAndTranscribe, releaseMic]);

  // Keep wake-word mode synced with setting when not in active push-to-talk
  useEffect(() => {
    if (settings.wakeWordEnabled && !recordingRef.current && !wakeActiveRef.current) {
      void startWakeWordLoop();
    } else if (!settings.wakeWordEnabled && wakeActiveRef.current) {
      releaseMic();
      setIsWakeListening(false);
    }
  }, [releaseMic, settings.wakeWordEnabled, startWakeWordLoop]);

  useEffect(() => {
    return () => {
      releaseMic();
      stopSpeaking();
    };
  }, [releaseMic, stopSpeaking]);

  const toggleVoiceCommand = useCallback(() => {
    if (recordingRef.current) {
      void stopCommandListening(true).then(() => {
        if (settings.wakeWordEnabled) void startWakeWordLoop();
      });
    } else {
      void startCommandListening();
    }
  }, [
    settings.wakeWordEnabled,
    startCommandListening,
    startWakeWordLoop,
    stopCommandListening,
  ]);

  return {
    isListening,
    isWakeListening,
    isSpeaking,
    interimText,
    audioEnergy,
    voices,
    speechSupported,
    toggleVoiceCommand,
    speak,
    stopSpeaking,
  };
}
