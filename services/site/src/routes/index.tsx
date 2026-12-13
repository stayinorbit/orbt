import { Title, Meta } from "@solidjs/meta"
import { Show } from "solid-js"
import { useI18n } from "~/context/i18n"
import { config } from "~/config"
import { availableDesktopBuilds, getDownloadHref, requestOS } from "~/lib/download"
import "./simple-home.css"

/**
 * The home page, on purpose plain: a short text in the middle of a dark page and the downloads for every
 * platform. Anything more (product tours, previews, marketing sections) was removed; the plugins page and
 * the legal pages are the only other pages this site serves.
 */
export default function Home() {
  const i18n = useI18n()
  // The visitor's OS from the request, so the main button is right before any script runs.
  const os = requestOS()
  // Only platforms whose installer is published on the pinned GitHub release get a button. When the
  // release list is empty (a build without GitHub access) every known build is offered as before.
  const builds = availableDesktopBuilds()
  const matching = builds.find((build) => build.platform === os)
  const primary = matching ?? builds[0]
  const platforms = [...new Set(builds.map((build) => build.platform))].join(", ")
  const primaryLabel = primary
    ? matching
      ? `Download for ${os}`
      : `Download for ${primary.platform}`
    : "No installers are published yet"

  return (
    <main class="sh-page">
      <div class="sh-col">
        <header class="sh-head">
          <svg class="sh-logo" viewBox="0 0 240 300" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <g transform="translate(120 150) scale(1.15)">
              <g transform="rotate(-40)">
                <ellipse rx="120" ry="48" stroke="currentColor" stroke-width="7" fill="none" />
              </g>
              <circle r="68" stroke="currentColor" stroke-width="7" fill="none" />
              <circle cx="92" cy="-34" r="8" fill="currentColor" />
            </g>
          </svg>
          <h1>Orbt</h1>
        </header>

        <Title>Orbt — Download for Windows, Mac and Linux</Title>
        <Meta
          name="description"
          content="Orbt is a desktop app for coding with AI agents. Download it for Windows, macOS or Linux."
        />

        <p class="sh-lead">
          Orbt is a desktop app for coding with AI agents. It runs locally on your machine — download it for
          Windows, Mac or Linux, and add plugins and skills from the marketplace whenever you need them.
        </p>

        <section class="sh-panel" aria-label="Download Orbt">
          <div class="sh-panel-head">
            <span>Download Orbt</span>
            <span class="sh-badge">Free</span>
          </div>
          <Show
            when={primary}
            keyed
            fallback={<p class="sh-primary-empty">{primaryLabel}</p>}
          >
            {(build) => (
              <a class="sh-primary" href={getDownloadHref(build.id)} data-desktop-download>
                {primaryLabel}
                <span aria-hidden="true"> →</span>
              </a>
            )}
          </Show>
          <div class="sh-builds">
            {builds.map((build) => (
              <a href={getDownloadHref(build.id)}>
                <span>{i18n.t(build.label)}</span>
                <span aria-hidden="true">→</span>
              </a>
            ))}
          </div>
        </section>

        <p class="sh-links-title">Or use one of these:</p>
        <nav class="sh-links" aria-label="Orbt links">
          <a href="/plugins">
            <span aria-hidden="true">→</span> Plugins marketplace
          </a>
          <a href={config.github.repoUrl} target="_blank" rel="noreferrer">
            <span aria-hidden="true">→</span> Source code on GitHub
          </a>
          <a href="/legal">
            <span aria-hidden="true">→</span> Legal
          </a>
        </nav>

        <p class="sh-note">
          {platforms ? `Available for ${platforms}.` : "No installers are published yet."}{" "}
          <a href="/legal/privacy-policy">Privacy Policy</a> ·{" "}
          <a href="/legal/terms-of-service">Terms of Service</a>
        </p>
      </div>
    </main>
  )
}
