# GANUU AI — Voice-First J.A.R.V.I.S. & U.L.T.R.O.N. Desktop Assistant

A futuristic Windows desktop voice assistant built with **Electron + React + TypeScript + Python**, featuring **Neural Edge-TTS voices**, reliable **WAV microphone speech recognition**, **Smart Home control** (lights, fans, AC, appliances), **full Windows laptop voice automation**, and a **Cross-Device Neural Mesh** to access files, documents, and pictures from any connected device.

## Key Capabilities

1. **Reliable Two-Way Neural Voice Engine**
   - **Speaks out loud** using Microsoft Neural Edge-TTS (`en-GB-RyanNeural` for J.A.R.V.I.S., `en-US-ChristopherNeural` for U.L.T.R.O.N.) with automatic offline `pyttsx3` and browser fallbacks.
   - **Hears you reliably** inside Electron by recording microphone WAV audio with automatic pause detection and transcribing via Gemini Audio or zero-key `SpeechRecognition` (no broken `webkitSpeechRecognition` dependency).
   - Click the glowing holographic core or press **`Alt + Space`** to speak, or enable hands-free Wake Word (`Ganuu`, `Jarvis`, `Ultron`).
2. **Smart Home Control (Lights, Fans, AC, TV & Appliances)**
   - Voice & HUD controls in the **HOME** tab for lights (on/off + brightness %), fans (speed 1–5), AC (temperature °C), TV, coffee maker, geyser, and custom smart plugs.
   - Whole-room scenes: `"Work mode"`, `"Movie mode"`, `"Good night mode"`, `"Turn off all lights"`.
   - Connects to **real hardware** via **ESP32 / Tasmota Wi-Fi Relay URLs** or **Home Assistant REST API**.
3. **Full Laptop Voice Automation**
   - Open or close any app (`"Open Chrome"`, `"Close Notepad"`, `"Play Iron Man music on YouTube"`).
   - Keyboard & window control (`"Type hello world"`, `"Copy"`, `"Paste"`, `"Save file"`, `"Switch window"`, `"Minimize all windows"`, `"Take a screenshot"`).
   - Hardware control (`"Set brightness to 70%"`, `"Volume up"`, `"Mute"`, `"Lock my laptop"`).
4. **Connected Devices Memory & Universal File / Document / Picture Access**
   - Built-in LAN **Neural Device Mesh Hub** (`http://<YOUR-LAN-IP>:4777` + 6-digit Pairing PIN in the **MESH** tab).
   - Open the Portal URL on your **phone, tablet, or another laptop** on the same Wi-Fi to permanently register it in Ganuu's memory.
   - **Two-way access**: Browse, search, preview pictures, and download/open any file, document, or photo across your laptop, paired phones/tablets, peer laptops, and linked drives — via the **MESH** tab or by voice (`"Find my pictures"`, `"Search documents for resume"`, `"Show connected devices"`).

## Run

```powershell
npm start
```

Or in dev mode:

```powershell
npm run dev
```

## Hotkeys
- `Alt + Space` — Summon HUD & start listening
- `Ctrl + Shift + U` — Toggle J.A.R.V.I.S. / U.L.T.R.O.N. protocol
