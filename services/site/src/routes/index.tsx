import { Title, Meta } from "@solidjs/meta"
import { A } from "@solidjs/router"
import { docsUrl } from "~/lib/docs"
import { getDownloadHref, getDownloadPlatform, requestOS } from "~/lib/download"
import "./orbit-home.css"

export default function Home() {
  // Read the OS from the request so the static page's button is right before any script runs. The
  // product-action island refines the exact build once the browser reports the machine's chip.
  const os = requestOS()
  const downloadHref = () => getDownloadHref(getDownloadPlatform(os))
  const downloadLabel = () => (os ? `Download for ${os}` : "Download Orbit")

  const platforms = [
    { label: "macOS (Apple Silicon)", href: getDownloadHref("darwin-aarch64-dmg") },
    { label: "macOS (Intel)", href: getDownloadHref("darwin-x64-dmg") },
    { label: "Windows (x64)", href: getDownloadHref("windows-x64-nsis") },
    { label: "Windows (ARM64)", href: getDownloadHref("windows-aarch64-nsis") },
    { label: "Linux (.deb)", href: getDownloadHref("linux-x64-deb") },
    { label: "Linux (.AppImage)", href: getDownloadHref("linux-x64-appimage") },
  ] as const

  return (
    <div class="oi-page">
      <Title>ORBIT — The Autonomous AI Desktop IDE</Title>
      <Meta
        name="description"
        content="Orbit is the autonomous AI-powered desktop IDE. Local-first, multi-agent, zero-latency."
      />

      {/* ── HERO WITH RIPPLE EFFECT & CUBO-STYLE WORDMARK ── */}
      <section class="oi-hero">
        {/* Background Ripple Effect */}
        <div class="oi-ripple-container" aria-hidden="true">
          <div class="oi-ripple oi-ripple-1" />
          <div class="oi-ripple oi-ripple-2" />
          <div class="oi-ripple oi-ripple-3" />
          <div class="oi-ripple oi-ripple-4" />
        </div>

        {/* Center Brand Group */}
        <div class="oi-brand-center">
          {/* Orbital Logo Mark */}
          <div class="oi-logo-wrap">
            <svg class="oi-hero-logo" viewBox="0 0 240 300" fill="none" xmlns="http://www.w3.org/2000/svg">
              <g transform="translate(120 150) scale(1.15)">
                <g transform="rotate(-40)">
                  <ellipse rx="120" ry="48" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-opacity="0.5" />
                </g>
                <circle r="68" fill="#FFFFFF" />
                <circle cx="92" cy="-34" r="8" fill="#FFFFFF" />
              </g>
            </svg>
          </div>

          {/* Previous Double-Row Style: Clipped Top Ghost + Full Solid Row */}
          <div class="oi-wordmark-stack">
            <span class="oi-wordmark-ghost" aria-hidden="true">
              ORBIT
            </span>
            <span class="oi-wordmark-solid">
              ORBIT<sup class="oi-reg-sup">®</sup>
            </span>
          </div>
        </div>

        {/* Tagline */}
        <p class="oi-tagline">The Autonomous AI Desktop IDE</p>

        {/* Primary Desktop Download CTA */}
        <div class="oi-cta-wrap">
          <a href={downloadHref()} class="oi-btn-download" data-desktop-download>
            <span class="oi-btn-icon">↓</span> {downloadLabel()}
          </a>

          {/* Platform downloads. macOS and Linux only, each shown as its own visible option. */}
          <div class="oi-other-platforms">
            {platforms.map((platform) => (
              <a href={platform.href}>{platform.label}</a>
            ))}
          </div>
        </div>
      </section>

      {/* ── WHAT IS ORBIT (NO VISIBLE DIVIDER LINE) ── */}
      <section class="oi-section" id="about">
        <div class="oi-section-inner">
          <div class="oi-section-header">
            <span class="oi-section-label">01 / Foundation</span>
            <h2 class="oi-section-title">What is Orbit?</h2>
          </div>
          <p class="oi-section-body">
            A native desktop IDE where agents run whole development cycles, not word-by-word suggestions.
          </p>

          <div class="oi-stats-strip">
            <div class="oi-stat-item">
              <span class="oi-stat-tag">Latency</span>
              <span class="oi-stat-num">0ms</span>
              <span class="oi-stat-text">No cloud proxy. Every command runs on your machine.</span>
            </div>
            <div class="oi-stat-item">
              <span class="oi-stat-tag">Privacy</span>
              <span class="oi-stat-num">100% local</span>
              <span class="oi-stat-text">Code, keys and context never leave your computer.</span>
            </div>
            <div class="oi-stat-item">
              <span class="oi-stat-tag">Models</span>
              <span class="oi-stat-num">Your pick</span>
              <span class="oi-stat-text">Claude, GPT, Gemini or local models through Ollama.</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── WHY ORBIT (FEATURES) ── */}
      <section class="oi-section" id="why">
        <div class="oi-section-inner">
          <div class="oi-section-header">
            <span class="oi-section-label">02 / Architecture</span>
            <h2 class="oi-section-title">Built for autonomous engineering</h2>
          </div>

          <div class="oi-features-grid">
            <div class="oi-feature-card oi-feature-card--lead">
              <span class="oi-feature-num">01</span>
              <h3>Full development cycles</h3>
              <p>One task, start to finish. Orbit reads the repo, plans the change and runs the cycle itself.</p>
              <div class="oi-cycle">
                <span class="oi-cycle-step">Survey</span>
                <span class="oi-cycle-arrow">→</span>
                <span class="oi-cycle-step">Plan</span>
                <span class="oi-cycle-arrow">→</span>
                <span class="oi-cycle-step oi-cycle-step--active">Edit</span>
                <span class="oi-cycle-arrow">→</span>
                <span class="oi-cycle-step">Test</span>
                <span class="oi-cycle-arrow">→</span>
                <span class="oi-cycle-step">Verify</span>
              </div>
            </div>
            <div class="oi-feature-card">
              <span class="oi-feature-num">02</span>
              <h3>Multi-agent swarms</h3>
              <p>Background agents split the work. One hunts failures, one edits schemas, one reviews the diff.</p>
            </div>
            <div class="oi-feature-card">
              <span class="oi-feature-num">03</span>
              <h3>Your own models</h3>
              <p>Claude, GPT, Gemini or Ollama, with your keys and your endpoints.</p>
            </div>
            <div class="oi-feature-card">
              <span class="oi-feature-num">04</span>
              <h3>Deep Git awareness</h3>
              <p>Agents read branches, commits and staged diffs, then check the work against your repo rules.</p>
            </div>
            <div class="oi-feature-card">
              <span class="oi-feature-num">05</span>
              <h3>Sandboxed execution</h3>
              <p>Commands run inside a workspace sandbox with permissions you set.</p>
            </div>
            <div class="oi-feature-card">
              <span class="oi-feature-num">06</span>
              <h3>Open through MCP</h3>
              <p>Plug in any Model Context Protocol server, skill or automation.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── WHAT'S NEXT (EXPANDED DESKTOP ROADMAP) ── */}
      <section class="oi-section" id="next">
        <div class="oi-section-inner">
          <div class="oi-section-header">
            <span class="oi-section-label">03 / Roadmap</span>
            <h2 class="oi-section-title">What's Next for Orbit</h2>
            <p class="oi-section-subtitle">Upcoming releases designed for deep focus and autonomous workflows.</p>
          </div>

          <div class="oi-next-grid">
            {/* Visual Agent Canvas */}
            <div class="oi-next-card oi-next-card--highlight">
              <div class="oi-card-top">
                <span class="oi-badge oi-badge--active">Coming Soon</span>
                <span class="oi-card-category">Workspace</span>
              </div>
              <h3 class="oi-card-heading">Visual Agent Canvas</h3>
              <p class="oi-card-desc">
                An infinite zoomable canvas directly inside Orbit to map out complex multi-agent execution graphs.
                Observe agents researching, creating branches, running builds, and handing off work visually.
              </p>
              <div class="oi-card-preview-bar">
                <span class="oi-node">Planner Agent</span>
                <span class="oi-arrow">→</span>
                <span class="oi-node oi-node--active">Coder Subagent</span>
                <span class="oi-arrow">→</span>
                <span class="oi-node">Test Verifier</span>
              </div>
            </div>

            {/* Developer Community */}
            <div class="oi-next-card">
              <div class="oi-card-top">
                <span class="oi-badge">In Development</span>
                <span class="oi-card-category">Ecosystem</span>
              </div>
              <h3 class="oi-card-heading">Developer Community & Agent Hub</h3>
              <p class="oi-card-desc">
                A community registry to discover, share, and fork custom agent roles, specialized system prompts, MCP
                integrations, and custom workflow templates built by top engineers.
              </p>
              <ul class="oi-card-list">
                <li>• One-click installation for verified agent personas</li>
                <li>• Real-world task benchmarks and evaluation suites</li>
                <li>• Curated library of specialized MCP tools</li>
              </ul>
            </div>

            {/* Dev Music */}
            <div class="oi-next-card">
              <div class="oi-card-top">
                <span class="oi-badge">In Development</span>
                <span class="oi-card-category">Focus & Flow</span>
              </div>
              <h3 class="oi-card-heading">Integrated Lo-Fi & Focus Audio</h3>
              <p class="oi-card-desc">
                Never break your flow switching between music apps. Ambient generative soundscapes, synthwave, and
                uninterrupted coding beats streamed directly from Orbit's status dock.
              </p>
              <div class="oi-music-preview">
                <div class="oi-sound-bars">
                  <span class="oi-bar" />
                  <span class="oi-bar" />
                  <span class="oi-bar" />
                  <span class="oi-bar" />
                  <span class="oi-bar" />
                </div>
                <span class="oi-music-label">Orbit FM: Deep Space Lo-Fi [Live Stream]</span>
              </div>
            </div>

            {/* Micro Version Control */}
            <div class="oi-next-card">
              <div class="oi-card-top">
                <span class="oi-badge">Coming Soon</span>
                <span class="oi-card-category">Safety & Git</span>
              </div>
              <h3 class="oi-card-heading">Micro-Version Control & Time Machine</h3>
              <p class="oi-card-desc">
                Fine-grained, reversible execution snapshots. Step backwards through any individual agent operation with
                visual side-by-side diffing before changes ever touch your repository branches.
              </p>
              <div class="oi-card-preview-bar">
                <span class="oi-history-dot active">Snapshot #42</span>
                <span class="oi-history-dot">Snapshot #41</span>
                <span class="oi-history-dot">Snapshot #40</span>
                <span class="oi-revert-tag">Revert Instantly</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── DOCUMENTATION TEASER ── */}
      <section class="oi-section oi-section--docs-teaser">
        <div class="oi-section-inner">
          <div class="oi-docs-box">
            <div class="oi-docs-box-left">
              <span class="oi-section-label">04 / Documentation</span>
              <h2 class="oi-docs-title">Read the Orbit Docs</h2>
              <p class="oi-docs-text">
                Quick guides on setting up Orbit Desktop, configuring your API keys, orchestrating multi-agent tasks,
                and mastering keyboard shortcuts.
              </p>
              <div class="oi-docs-actions">
                <A href={docsUrl()} class="oi-btn-primary">
                  Explore Documentation →
                </A>
                <a href={downloadHref()} class="oi-btn-secondary">
                  Download Desktop App
                </a>
              </div>
            </div>
            <div class="oi-docs-box-right">
              <div class="oi-ide-mockup">
                <div class="oi-ide-bar">
                  <span class="oi-dot red" />
                  <span class="oi-dot yellow" />
                  <span class="oi-dot green" />
                  <span class="oi-ide-title">Orbit Desktop — Autonomous Agent</span>
                </div>
                <div class="oi-ide-content">
                  <div class="oi-ide-row">
                    <span class="oi-ide-icon">✦</span> <strong>Agent:</strong> Refactoring auth pipeline and generating
                    tests
                  </div>
                  <div class="oi-ide-detail">• Read 14 project files into workspace memory</div>
                  <div class="oi-ide-detail">• Applied 3 contiguous diffs across src/auth/</div>
                  <div class="oi-ide-detail">• Ran test suite: 18 passed, 0 failed</div>
                  <div class="oi-ide-success">✓ Workspace ready for review</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── MINIMAL FOOTER ── */}
      <footer class="oi-footer-full">
        <div class="oi-footer-inner">
          <div class="oi-footer-main">
            <div class="oi-footer-brand-col">
              <A href="/" class="oi-footer-brand-title">
                <svg class="oi-footer-icon" viewBox="0 0 240 300" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <g transform="translate(120 150) scale(1.15)">
                    <g transform="rotate(-40)">
                      <ellipse rx="120" ry="48" fill="none" stroke="#EEEEEE" stroke-width="8" stroke-opacity="0.3" />
                    </g>
                    <circle r="72" fill="#FFFFFF" />
                    <circle cx="90" cy="-35" r="7" fill="#EEEEEE" />
                  </g>
                </svg>
                <span>ORBIT</span>
              </A>
              <p class="oi-footer-slogan">The autonomous AI desktop IDE for high-velocity software engineering.</p>
            </div>

            <div class="oi-footer-links-group">
              <div class="oi-footer-col">
                <span class="oi-footer-head">Product</span>
                <a href={downloadHref()}>Download</a>
                <a href="#about">About</a>
                <a href="#why">Capabilities</a>
                <a href="#next">Roadmap</a>
              </div>
              <div class="oi-footer-col">
                <span class="oi-footer-head">Resources</span>
                <A href={docsUrl()}>Documentation</A>
                <A href={docsUrl("#shortcuts")}>Shortcuts</A>
                <A href={docsUrl("#models")}>Connecting Models</A>
                <span class="oi-footer-soon">Orbt Hub · Coming soon</span>
              </div>
            </div>
          </div>

          <div class="oi-footer-bottom">
            <span>© {new Date().getFullYear()} Orbt. All rights reserved.</span>
            <span>Local-First · Autonomous · Pure Performance</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
