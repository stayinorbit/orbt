<p align="center">
  <img src="brand/orbt-lockup.svg" alt="Orbt" width="640" />
</p>

<p align="center">The AI development environment.</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-black?style=flat-square" /></a>
</p>

---

Orbt is a local-first, full-featured AI development environment. It pairs an autonomous AI agent with a high-performance code editor, interactive terminal UI (TUI), desktop application (Electron), and community platform (**Orbt Hub**).

---

## ⚡ Quick Start

### Prerequisites
- **[Bun](https://bun.sh)** (v1.4.0+ recommended)
- **Node.js** (v22+ for certain native dependencies)
- **Git**

```bash
# Clone the repository
git clone https://github.com/anomalyco/orbt.git
cd orbt

# Install workspace dependencies
bun install
```

---

## 🚀 Running Orbt

Orbt can be run in multiple modes depending on your workflow:

### 1. Terminal UI (CLI / TUI)
Interactive AI development environment directly inside your terminal:
```bash
# Start in the current directory
bun dev

# Start in another project directory
bun dev C:\path\to\your\project

# Or run the CLI directly
bun run --cwd packages/cli src/index.ts
```

### 2. Desktop Application (Electron)
The standalone desktop IDE application:
```bash
bun run dev:desktop
```
> *Tip: On Windows, make sure Electron and node-pty build dependencies are configured if running for the first time.*

### 3. Web IDE (Browser App)
The full web-based IDE (SolidJS + Tailwind + Vite):
```bash
bun run dev:web
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

### 4. Orbt Hub
Local-first developer community server for sharing sessions, code, and music:
```bash
bun run dev:hub
```
Open [http://127.0.0.1:4097](http://127.0.0.1:4097) in your browser.

---

## 📦 Architecture & Workspace Structure

| Package | Purpose |
| --- | --- |
| `packages/cli` | The `orbt` CLI command, service lifecycle, ACP, and Hub integration |
| `packages/tui` | High-performance OpenTUI terminal interface |
| `packages/app` | SolidJS Web & Desktop IDE frontend (editor, chat, music player, titlebar) |
| `packages/desktop` | Electron wrapper and desktop runtime bridges |
| `packages/hub` | Orbt Hub server (sessions, posts, chunked music streaming & uploads, SQLite) |
| `packages/gui-plugins` | File browser, Pierre tree, syntax viewer, and file management plugins |
| `packages/core` | Sessions, agents, tools, permissions, file operations, persistence |
| `packages/server` | HTTP server and runtime composition |
| `packages/protocol` | Public HTTP API contracts & Effect HttpApi specifications |
| `packages/schema` | Shared wire and storage schemas |
| `packages/client` | Auto-generated SDK clients |
| `packages/ui` | Design system, token catalog, and icon system |

---

## 🛠️ Key Features & Slash Commands

### 📂 IDE Layout & File Management
- **Default IDE Layout**: File tree is on the **left**, AI chat is on the **right**.
- **`/swap`**: Swap side panel positions (move chat to left / right) instantly.
- **`/editor`**: Toggle distraction-free full-screen code editor mode (`Esc` to exit).
- **Inline Editing & `Ctrl + S`**: Open any file and type immediately. Pressing `Ctrl + S` (`Cmd + S`) automatically saves the file, synchronizes the workspace, and displays a save toast.
- **File Tree Context Menu**: Right-click on any file or folder in the tree:
  - **New File**: Create a file in that folder.
  - **New Folder**: Create a directory in that folder.
  - **Copy Relative Path** / **Copy Full Path**: Copy file paths to clipboard.

### 🎵 Developer Music Player (`/music`)
- Focus audio player with CC0 lo-fi, synthwave, ambient, and chillhop tracks.
- **Offline Mode**: Download any track with one click to cache locally for internet-free listening.
- **Hub Integration**: Automatically streams developer music tracks uploaded to Orbt Hub.
- **Resilient Chunked Upload**: Upload your own audio files directly to the Hub in 512 KB chunks with live progress reporting.

### 🌐 Orbt Hub & Session Sharing (`/share`, `/hub`)
- **Clickable Hub Button**: Dedicated button in the top navigation bar to open Orbt Hub.
- **`/hub`**: Slash command to launch Orbt Hub in your browser.
- **`/share` (Desktop)**: Summarizes the current interactive session into formatted markdown and publishes directly to Orbt Hub with an instant public URL copied to your clipboard.
- **CLI Commands**:
  ```bash
  # Open Hub in browser
  orbt hub open

  # Share current session or select interactively
  orbt session share
  orbt hub share [session-id]

  # List community tracks on Hub
  orbt hub music list

  # Upload audio track in chunks to Hub
  orbt hub music upload ./focus-track.mp3 --title "Night Shift" --genre "synthwave"
  ```

---

## 🧪 Verification & Building

```bash
# Run typecheck across all packages
bun run typecheck

# Full lint and typecheck
bun run check

# Package CLI binaries
bun run pack
```

---

## 📄 License

[MIT](./LICENSE)
