import { Title, Meta } from "@solidjs/meta"
import { A } from "@solidjs/router"
import { getDownloadHref } from "~/lib/download"
import "./docs.css"

export default function DocsPage() {
  return (
    <div class="od-page">
      <Title>Documentation — ORBIT Desktop IDE</Title>
      <Meta
        name="description"
        content="Getting started guide, keyboard shortcuts, agent workflows, and model setup for Orbit Desktop."
      />

      {/* ── TOP HEADER ── */}
      <header class="od-header">
        <A href="/" class="od-brand">
          <svg class="od-brand-logo" viewBox="0 0 240 300" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g transform="translate(120 150) scale(1.15)">
              <g transform="rotate(-40)"><ellipse rx="120" ry="48" fill="none" stroke="#EEEEEE" stroke-width="8" stroke-opacity="0.3"/></g>
              <circle r="72" fill="#FFFFFF"/>
              <circle cx="90" cy="-35" r="7" fill="#EEEEEE"/>
            </g>
          </svg>
          <span class="od-brand-name">ORBIT</span>
          <span class="od-badge">DESKTOP DOCS</span>
        </A>

        <div class="od-header-right">
          <A href="/" class="od-link-back">← Back to Orbit</A>
          <a href={getDownloadHref("darwin-aarch64-dmg")} class="od-btn-dl">Download Desktop</a>
        </div>
      </header>

      {/* ── MAIN CONTENT ── */}
      <main class="od-container">
        {/* Intro */}
        <div class="od-intro">
          <span class="od-section-num">Orbit Desktop Guide</span>
          <h1 class="od-title">Get Started with Orbit</h1>
          <p class="od-lead">
            Orbit is an autonomous AI-powered desktop IDE designed for high-velocity software engineering.
            Everything runs locally on your workstation with zero cloud telemetry.
          </p>
        </div>

        {/* 1. Installation */}
        <section class="od-section" id="install">
          <h2 class="od-heading">1. Desktop Installation</h2>
          <p class="od-text">
            Download the installer package for your operating system:
          </p>
          <div class="od-downloads-row">
            <a href={getDownloadHref("darwin-aarch64-dmg")} class="od-dl-card">
              <span class="od-dl-os">macOS</span>
              <span class="od-dl-arch">Apple Silicon (.dmg)</span>
            </a>
            <a href={getDownloadHref("darwin-x64-dmg")} class="od-dl-card">
              <span class="od-dl-os">macOS</span>
              <span class="od-dl-arch">Intel (.dmg)</span>
            </a>
            <a href={getDownloadHref("windows-x64-nsis")} class="od-dl-card">
              <span class="od-dl-os">Windows</span>
              <span class="od-dl-arch">64-bit Installer (.exe)</span>
            </a>
            <a href={getDownloadHref("linux-x64-appimage")} class="od-dl-card">
              <span class="od-dl-os">Linux</span>
              <span class="od-dl-arch">Standalone (.AppImage)</span>
            </a>
            <a href={getDownloadHref("linux-x64-deb")} class="od-dl-card">
              <span class="od-dl-os">Linux</span>
              <span class="od-dl-arch">Debian / Ubuntu (.deb)</span>
            </a>
          </div>
        </section>

        {/* 2. Opening Your First Project */}
        <section class="od-section" id="workflow">
          <h2 class="od-heading">2. Project Workflow</h2>
          <p class="od-text">
            Orbit operates directly inside your local Git repositories:
          </p>
          <ol class="od-steps">
            <li>
              <strong>Open Workspace:</strong> Drag any code folder into the Orbit window, or use <kbd>Cmd</kbd> + <kbd>O</kbd>.
            </li>
            <li>
              <strong>Prompt the Agent:</strong> Open the agent bar (<kbd>Cmd</kbd> + <kbd>K</kbd>), describe what you want done, and hit <kbd>Cmd</kbd> + <kbd>Enter</kbd>.
            </li>
            <li>
              <strong>Observe Execution:</strong> The agent navigates your directory tree, plans file edits, and runs tests in the background.
            </li>
            <li>
              <strong>Review Diff:</strong> Review side-by-side file changes before approving. You retain full control over every commit.
            </li>
          </ol>
        </section>

        {/* 3. Keyboard Shortcuts */}
        <section class="od-section" id="shortcuts">
          <h2 class="od-heading">3. Essential Keyboard Shortcuts</h2>
          <div class="od-shortcuts-grid">
            <div class="od-shortcut">
              <span class="od-keys"><kbd>Cmd</kbd> + <kbd>K</kbd></span>
              <span class="od-desc">Universal Command Palette</span>
            </div>
            <div class="od-shortcut">
              <span class="od-keys"><kbd>Cmd</kbd> + <kbd>Enter</kbd></span>
              <span class="od-desc">Dispatch Prompt to Agent</span>
            </div>
            <div class="od-shortcut">
              <span class="od-keys"><kbd>Esc</kbd></span>
              <span class="od-desc">Pause / Stop Running Agent</span>
            </div>
            <div class="od-shortcut">
              <span class="od-keys"><kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd></span>
              <span class="od-desc">Switch Agent Persona</span>
            </div>
            <div class="od-shortcut">
              <span class="od-keys"><kbd>Cmd</kbd> + <kbd>B</kbd></span>
              <span class="od-desc">Toggle Project Explorer</span>
            </div>
            <div class="od-shortcut">
              <span class="od-keys"><kbd>Cmd</kbd> + <kbd>`</kbd></span>
              <span class="od-desc">Toggle Integrated Terminal</span>
            </div>
          </div>
        </section>

        {/* 4. Connecting Models */}
        <section class="od-section" id="models">
          <h2 class="od-heading">4. Connecting Models</h2>
          <p class="od-text">
            Orbit supports cloud and local model providers. Open <strong>Settings → Models</strong> in Orbit Desktop to add your keys:
          </p>
          <ul class="od-model-list">
            <li><strong>Anthropic:</strong> Claude 3.7 Sonnet & 3.5 Sonnet (Recommended for complex refactoring)</li>
            <li><strong>OpenAI:</strong> GPT-4o, o1, and o3-mini reasoning models</li>
            <li><strong>Google Gemini:</strong> Gemini 2.0 Flash & Gemini 1.5 Pro</li>
            <li><strong>Local / Offline:</strong> Ollama & LM Studio (100% private, no internet connection required)</li>
          </ul>
        </section>

        {/* 5. Project Configuration */}
        <section class="od-section" id="config">
          <h2 class="od-heading">5. Configuration: orbit.json</h2>
          <p class="od-text">
            Create an optional <code>.orbit/config.json</code> in your project root to customize default settings:
          </p>
          <div class="od-codebox">
            <pre>{`{
  "model": "anthropic/claude-sonnet-3-7",
  "theme": "matte-black",
  "sandbox": {
    "allowPaths": ["./src", "./tests"],
    "network": false
  },
  "rules": [
    "Run tests before finalizing changes",
    "Keep functions pure and concise"
  ]
}`}</pre>
          </div>
        </section>

        {/* Back to top / download footer */}
        <div class="od-footer-cta">
          <p>Ready to try autonomous development?</p>
          <a href={getDownloadHref("darwin-aarch64-dmg")} class="od-btn-cta">Download Orbit Desktop</a>
        </div>
      </main>
    </div>
  )
}
