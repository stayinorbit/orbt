import { Title } from "@solidjs/meta"
import { onMount } from "solid-js"
import { mount } from "~/client/islands/plugins"
import "./plugins.css"

/** The public plugin list. The cards load from /plugins.json, so a new listing shows without a deploy. */
export default function Plugins() {
  // Production serves this page as static HTML, where the island in src/client/islands.ts runs it. The
  // development server hydrates the page instead, so the page has to mount the same island itself.
  onMount(() => {
    const root = document.querySelector("[data-plugin-registry]")
    if (root instanceof HTMLElement) mount(root)
  })

  return (
    <main class="plug-page" data-page="plugins">
      <header class="plug-head">
        <a class="plug-back" href="/">
          Orbt
        </a>
        <h1>Plugins</h1>
        <p class="plug-lead">
          Add features to Orbt. Install one from the desktop app under Settings, Extensions, Marketplace, and remove it
          there when you no longer need it.
        </p>
      </header>

      <aside class="plug-notice" aria-label="Marketplace status">
        <p class="plug-notice-title">Marketplace in development</p>
        <p>
          Browsing, installing and updating plugins from inside the app is being built now. When it ships, every plugin
          will be listed here with its version, platform and the permissions it asks for, and installing one will be a
          single click in Orbt. Nothing is installable yet, so this list is empty on purpose.
        </p>
      </aside>

      <div class="plug-list" data-plugin-registry aria-live="polite">
        <p class="plug-note">Loading plugins</p>
      </div>

      <footer class="plug-foot">
        <a href="/plugins/admin">Maintainers</a>
      </footer>

      <Title>Plugins · Orbt</Title>
    </main>
  )
}
