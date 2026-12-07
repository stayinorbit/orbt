import { Title } from "@solidjs/meta"
import "./plugins.css"

/** The public plugin list. The cards load from /plugins.json, so a new listing shows without a deploy. */
export default function Plugins() {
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
