<div align="center">

# ⚡ Ganuu.Ai

### Dual-Mode Holographic Desktop AI Assistant — **Nano Mode** & **Ultra Mode**

*Inspired by J.A.R.V.I.S. & Ultron AI · Voice-First Laptop Automation · Smart Home IoT Control · Cross-Device Neural File Mesh*

<p>
  <img src="https://img.shields.io/badge/Electron-33-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=0b0f19" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Google_Gemini-3.5_Flash-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/Python-Automation_%26_TTS-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/Platform-Windows_10%2F11-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />
</p>

<br />

<img src="assets/ganuu-hud-preview.jpg" alt="Ganuu.Ai Holographic Desktop HUD" width="96%" />

<p>
  <a href="#-core-capabilities">Features</a> •
  <a href="#-dual-mode-architecture">Nano vs Ultra Mode</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-voice-command-cheat-sheet">Voice Commands</a> •
  <a href="#-quick-start">Quick Start</a>
</p>

</div>

---

## ✨ Overview

**Ganuu.Ai** is a futuristic Windows desktop AI assistant built with **Electron, React, TypeScript, Vite, and Python**. It pairs an audio-reactive holographic HUD and real-time system telemetry with a **22-tool agentic AI brain** powered by **Google Gemini** (with OpenAI, Anthropic Claude, and custom OpenAI-compatible provider support — plus an offline local command engine).

Talk to **Ganuu.Ai** naturally to control your **smart home appliances**, automate your **entire Windows laptop**, inspect your **live screen or webcam**, and search, preview, or open **any file, document, or picture across all connected phones and laptops** over your local Wi-Fi.

---

## 🎭 Dual-Mode Architecture

Switch instantly from the titlebar, with **`Ctrl + Shift + U`**, or by voice (*"Switch to Ultra Mode"* / *"Activate Nano Mode"*). Single-channel neural speech locks ensure only the active mode's voice ever speaks.

| Capability | 🔵 Nano Mode *(J.A.R.V.I.S.-Inspired)* | 🔴 Ultra Mode *(Ultron-Inspired)* |
| :--- | :--- | :--- |
| **HUD Theme** | Cyan & Arc Gold holographic Stark core | Crimson & Obsidian fractured neural-web core |
| **Neural Voice** | `en-GB-RyanNeural` (refined British cadence) | `en-US-ChristopherNeural` (deep resonant cadence) |
| **Personality** | Poised, loyal, subtly witty engineering precision | Sharp, direct, hyper-analytical, proactive strategist |
| **Core Visualizer** | Rotating concentric Arc Reactor rings + spectrum | Jagged geodesic neural synapses + plasma tendrils |

---

## 🚀 Core Capabilities

### 🎙️ Two-Way Neural Voice Engine
- **Studio-Grade Neural Voices**: Powered by Microsoft `edge-tts` with offline `pyttsx3` and browser fallbacks, driving live audio-reactive animations on the 60fps Canvas core.
- **Reliable Microphone Capture**: Records 16 kHz WAV audio directly via Web Audio with automatic silence detection (auto-sends ~1.3s after you stop speaking) and transcribes via **Gemini Multimodal Audio** or zero-key `SpeechRecognition`.
- **Hands-Free Wake Word**: Optional continuous wake-word listening (`Ganuu`, `Jarvis`, `Ultron`) plus global **`Alt + Space`** push-to-talk from any app.

### 💡 Smart Home & IoT Appliance Control
- Built-in **HOME** HUD panel & voice control for **Lights** (on/off + brightness %), **Fans** (speed 1–5), **AC** (16–30 °C), **Smart TV**, **Coffee Maker**, **Water Geyser**, and custom smart plugs.
- **Whole-Room Scenes**: One-click or spoken presets (`Work`, `Movie`, `Good Night`, `All On`, `All Off`).
- **Real Hardware Ready**: Bind any device to **ESP32 / Tasmota Wi-Fi Relay URLs** (`ON`/`OFF` endpoints) or **Home Assistant REST API** (`entity_id` + Long-Lived Token).

### 💻 Full Voice-Controlled Windows Laptop Automation
- **Apps & Media**: Open or close any Windows app (`VS Code`, `Chrome`, `Terminal`, `Spotify`, `WhatsApp`, `Calculator`), search/play directly on YouTube, and control system volume & media playback.
- **Keyboard, Mouse & Window Control**: Dictate text (`"Type hello world"`), fire hotkeys (`Copy`, `Paste`, `Undo`, `Save`), switch/focus/minimize/close windows, and save screenshots via `PyAutoGUI` & `PyGetWindow`.
- **Hardware & Safety Gate**: Adjust laptop screen brightness via WMI, lock workstation, monitor live CPU/RAM/Disk/Battery/Top Processes, and run PowerShell commands protected by a **1-click Operator Approval Gate** for mutating/risky commands.

### 🌐 Cross-Device Neural Mesh & Universal File Access
- Built-in LAN **Neural Device Mesh Hub** (`http://<YOUR-LAN-IP>:4777`) secured with a **6-digit Pairing PIN**.
- **Zero-Install Companion Web Portal**: Open the portal URL on any **phone, tablet, or second laptop** on the same Wi-Fi to permanently register it in **Ganuu.Ai's Device Memory**.
- **Two-Way Universal Access**:
  - Browse, search, **preview pictures inline**, send photos to AI vision, and **open any document or file** across this laptop, synced phones/tablets, peer laptops, and linked drives — via the **MESH** tab or by voice.
  - Send remote directives to **Ganuu.Ai** directly from your phone browser.

### 👁️ Live Screen/Webcam Vision, Memory & Proactive Alerts
- **On-Demand Optics**: Attach a live display capture or webcam snapshot, or simply ask *"Look at my screen and help me debug this"*.
- **Autonomous Watch Mode**: Periodically observes your screen and speaks up only if it spots an actionable bug, error dialog, or workflow bottleneck.
- **Persistent Memory & Reminders**: Long-term local memory bank + background reminder daemon with native Windows desktop notifications and spoken HUD alerts.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    U[Voice / Text / Screen / Webcam] --> HUD[React + Canvas Holographic HUD]
    HUD <--> IPC[Electron Preload & IPC Bridge]
    IPC --> BRAIN[AI Brain · Gemini 3.5 / OpenAI / Claude / Offline Core]
    IPC --> VOICE[Neural Voice Engine · Edge-TTS & WAV STT]
    BRAIN --> HOME[Smart Home Engine · HUD / ESP32 / Home Assistant]
    BRAIN --> PC[Windows PC Control · PowerShell / PyAutoGUI / Telemetry]
    BRAIN --> MESH[LAN Neural Device Mesh · Port 4777 + PIN]
    MESH <--> DEV[Paired Phones · Tablets · Peer Laptops · Drives]
    BRAIN --> MEM[Local Store · Memory · Reminders · History]
```

---

## 🗣️ Voice Command Cheat Sheet

| Category | Example Spoken / Typed Commands |
| :--- | :--- |
| **Modes** | `"Switch to Ultra Mode"` · `"Activate Nano Mode"` |
| **Smart Home** | `"Turn on bedroom light"` · `"Set ceiling fan speed to 4"` · `"Set AC to 22 degrees"` · `"Movie mode"` · `"Turn off all lights"` |
| **Laptop Control** | `"Open Chrome"` · `"Play Iron Man soundtrack on YouTube"` · `"Set brightness to 70%"` · `"Type hello world"` · `"Take a screenshot"` · `"Minimize all windows"` · `"Lock my laptop"` |
| **Connected Devices** | `"Show connected devices"` · `"Find my pictures"` · `"Search documents for resume"` · `"Open report.pdf"` |
| **Vision & Intel** | `"Look at my screen and help me"` · `"Give me my morning briefing"` · `"Remind me in 10 minutes to review notes"` · `"Remember I prefer TypeScript"` |

---

## ⚡ Quick Start

### Prerequisites
- **Windows 10 / 11**
- **Node.js 20+** and **npm**
- **Python 3.10+** with voice & automation helpers:
  ```powershell
  pip install edge-tts SpeechRecognition pyautogui pygetwindow psutil pyttsx3
  ```

### Installation & Launch
```powershell
git clone https://github.com/Gaurav-Builds/Ganuu.Ai.git
cd Ganuu.Ai
npm install
npm start
```

*(Use `npm run dev` for live-reloading development mode.)*

### Linking Your Google Gemini API Key
1. Get a free API key from [Google AI Studio](https://aistudio.google.com/apikey) *(supports both `AIza...` and `AQ....` keys)*.
2. Either click **`LINK GEMINI API`** in the top-right bar of the app and click **Test API**, **or** copy `.env.example` to `.env`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. Restart with `npm start` — the status pill turns green (**`GEMINI LIVE`**).

> **Note:** Even without an API key, **Ganuu.Ai** runs in **Local Tactical Mode** with full voice, smart home, laptop control, telemetry, reminders, web search, and device mesh capabilities.

---

## ⌨️ Global Hotkeys

| Shortcut | Action |
| :--- | :--- |
| `Alt + Space` | Summon **Ganuu.Ai** window & start listening for a voice command |
| `Ctrl + Shift + U` | Toggle instantly between **Nano Mode** and **Ultra Mode** |

---

## 📂 Project Structure

```text
Ganuu.Ai/
├── electron/
│   ├── main.ts                  # Electron window, global hotkeys, reminder daemon & IPC
│   ├── preload.ts               # Context-isolated renderer API bridge
│   └── services/
│       ├── aiBrain.ts           # Multi-provider AI brain (Gemini/OpenAI/Claude) + 22 tools
│       ├── deviceMesh.ts        # LAN Device Mesh HTTP hub, mobile portal & file access
│       ├── envLoader.ts         # Automatic .env loader & key sync
│       ├── pcControl.ts         # Windows app launch, brightness, PowerShell gate, screen capture
│       ├── smartHome.ts         # Lights, fans, AC, scenes, ESP32 webhooks & Home Assistant
│       ├── storage.ts           # Persistent local store (settings, memory, reminders, devices)
│       ├── telemetry.ts         # Real-time CPU, RAM, Disk, Battery & process monitor
│       ├── voiceService.ts      # Neural Edge-TTS & Gemini/SpeechRecognition STT bridge
│       └── webTools.ts          # Live DuckDuckGo/Wikipedia search, weather & page reader
├── scripts/
│   ├── build-electron.mjs       # esbuild bundler for Electron main & preload
│   ├── laptop_control.py        # PyAutoGUI & PyGetWindow desktop automation helper
│   └── voice_helper.py          # Edge-TTS neural voice + offline pyttsx3 & WAV STT helper
├── shared/
│   └── types.ts                 # Shared TypeScript interfaces across main & renderer
└── src/
    ├── App.tsx                  # Main 3-column tactical HUD command deck
    ├── components/
    │   ├── NeuralCoreCanvas.tsx # 60fps audio-reactive Arc Reactor / Neural Web canvas
    │   ├── TelemetryPanel.tsx   # Live circular SVG gauges & quick PC control deck
    │   ├── SmartHomePanel.tsx   # Interactive lights, fans, AC, appliances & scenes UI
    │   ├── DeviceMeshPanel.tsx  # Pairing PIN/URL, device memory & cross-device file previewer
    │   ├── IntelPanel.tsx       # Tabbed Control & Mesh wing (Home/Mesh/Vision/Mem/Alerts)
    │   └── SettingsModal.tsx    # Core Config modal with live API tester & voice settings
    ├── hooks/
    │   └── useVoiceEngine.ts    # Single-channel WAV recorder, VAD auto-stop & TTS playback
    └── styles/hud.css           # Holographic blueprint HUD theme (Nano & Ultra CSS tokens)
```

---

## 👨‍💻 Author

Built by **Gaurav Kumar** ([@Gaurav-Builds](https://github.com/Gaurav-Builds))

[![GitHub](https://img.shields.io/badge/GitHub-Gaurav--Builds-181717?style=flat-square&logo=github)](https://github.com/Gaurav-Builds)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Gaurav_Kumar-0A66C2?style=flat-square&logo=linkedin)](https://www.linkedin.com/in/gaurav-kumar-2688771b3)
