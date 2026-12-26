import asyncio
import json
import os
import sys
import tempfile


async def run_edge_tts(text: str, voice: str, rate: str, pitch: str, out_path: str) -> bool:
    try:
        import edge_tts

        communicate = edge_tts.Communicate(
            text=text,
            voice=voice,
            rate=rate,
            pitch=pitch,
        )
        await communicate.save(out_path)
        return os.path.exists(out_path) and os.path.getsize(out_path) > 100
    except Exception:
        return False


def run_pyttsx3_tts(text: str, out_path: str, rate_wpm: int = 185) -> bool:
    try:
        import pyttsx3

        engine = pyttsx3.init()
        engine.setProperty("rate", rate_wpm)
        engine.save_to_file(text, out_path)
        engine.runAndWait()
        return os.path.exists(out_path) and os.path.getsize(out_path) > 100
    except Exception:
        return False


def handle_tts():
    raw = sys.stdin.read()
    payload = json.loads(raw)
    text = str(payload.get("text", "")).strip()
    protocol = str(payload.get("protocol", "jarvis"))
    out_path = str(payload.get("outPath", ""))
    voice_override = str(payload.get("voice", "")).strip()

    if not text or not out_path:
        print(json.dumps({"ok": False, "error": "Missing text or outPath"}))
        return

    if voice_override:
        voice = voice_override
    elif protocol == "ultron":
        voice = "en-US-ChristopherNeural"
    else:
        voice = "en-GB-RyanNeural"

    rate = "+4%" if protocol == "jarvis" else "-2%"
    pitch = "-2Hz" if protocol == "jarvis" else "-10Hz"

    ok = asyncio.run(run_edge_tts(text, voice, rate, pitch, out_path))
    if ok:
        print(json.dumps({"ok": True, "engine": "edge-tts", "mime": "audio/mpeg", "path": out_path}))
        return

    # Offline fallback via pyttsx3 -> WAV
    wav_path = os.path.splitext(out_path)[0] + ".wav"
    ok_offline = run_pyttsx3_tts(text, wav_path, 190 if protocol == "jarvis" else 170)
    if ok_offline:
        print(json.dumps({"ok": True, "engine": "pyttsx3", "mime": "audio/wav", "path": wav_path}))
        return

    print(json.dumps({"ok": False, "error": "Both edge-tts and offline TTS failed"}))


def handle_stt():
    raw = sys.stdin.read()
    payload = json.loads(raw)
    wav_path = str(payload.get("wavPath", "")).strip()
    lang = str(payload.get("lang", "en-US")).strip() or "en-US"

    if not wav_path or not os.path.exists(wav_path):
        print(json.dumps({"ok": False, "error": "WAV audio file not found"}))
        return

    try:
        import speech_recognition as sr

        recognizer = sr.Recognizer()
        with sr.AudioFile(wav_path) as source:
            audio_data = recognizer.record(source)

        text = recognizer.recognize_google(audio_data, language=lang)
        print(json.dumps({"ok": True, "text": text, "engine": "google-free-stt"}))
    except Exception as exc:
        err_name = type(exc).__name__
        if err_name == "UnknownValueError":
            print(json.dumps({"ok": True, "text": "", "engine": "google-free-stt"}))
        else:
            print(json.dumps({"ok": False, "error": f"{err_name}: {exc}"}))


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "tts":
        handle_tts()
    elif mode == "stt":
        handle_stt()
    else:
        print(json.dumps({"ok": False, "error": "Usage: voice_helper.py [tts|stt]"}))
