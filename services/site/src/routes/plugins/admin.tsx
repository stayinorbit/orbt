import { Meta, Title } from "@solidjs/meta"
import { onMount } from "solid-js"
import { mount } from "~/client/islands/plugin-admin"
import "./plugins.css"

/** The maintainer form. Every request it makes carries the token the maintainer enters. */
export default function PluginsAdmin() {
  // As on /plugins: the static build runs the island, the hydrated development page mounts it here.
  onMount(() => {
    const root = document.querySelector("[data-plugin-admin]")
    if (root instanceof HTMLElement) mount(root)
  })

  return (
    <main class="plug-page" data-page="plugins-admin">
      <header class="plug-head">
        <a class="plug-back" href="/plugins">
          Plugins
        </a>
        <h1>Maintain plugins</h1>
        <p class="plug-lead">
          Add, edit and remove the listings users see. Saving writes the registry the site and the desktop app read.
        </p>
      </header>

      <div data-plugin-admin>
        <form class="plug-token" data-token-form>
          <label class="plug-field">
            <span>Maintainer token</span>
            <input data-token type="password" autocomplete="current-password" placeholder="PLUGIN_ADMIN_TOKEN" />
          </label>
          <button class="plug-button" type="submit">
            Unlock
          </button>
        </form>

        <p class="plug-status" data-admin-status role="status"></p>

        <div class="plug-entries" data-admin-list></div>

        <div class="plug-actions">
          <button class="plug-button" type="button" data-add>
            Add plugin
          </button>
          <button class="plug-button plug-button-primary" type="button" data-save>
            Save registry
          </button>
        </div>

        <template data-admin-entry>
          <article class="plug-entry" data-entry>
            <div class="plug-entry-head">
              <strong data-entry-title>New plugin</strong>
              <button class="plug-button plug-button-quiet" type="button" data-remove>
                Remove
              </button>
            </div>
            <div class="plug-grid">
              <label class="plug-field">
                <span>ID</span>
                <input data-field="id" placeholder="linear" />
              </label>
              <label class="plug-field">
                <span>Name</span>
                <input data-field="name" placeholder="Linear" />
              </label>
              <label class="plug-field">
                <span>Package</span>
                <input data-field="package" placeholder="@acme/orbt-linear" />
              </label>
              <label class="plug-field">
                <span>Version</span>
                <input data-field="version" placeholder="1.0.0" />
              </label>
              <label class="plug-field">
                <span>Publisher</span>
                <input data-field="publisher" placeholder="Acme" />
              </label>
              <label class="plug-field">
                <span>Categories</span>
                <input data-field="categories" placeholder="integrations, developer-tools" />
              </label>
              <label class="plug-field plug-wide">
                <span>Summary</span>
                <input data-field="summary" placeholder="Your Linear issues in a side panel." />
              </label>
              <label class="plug-field plug-wide">
                <span>Description</span>
                <textarea data-field="description" rows="3"></textarea>
              </label>
              <label class="plug-field">
                <span>Homepage</span>
                <input data-field="homepage" placeholder="https://example.com" />
              </label>
              <label class="plug-field">
                <span>Repository</span>
                <input data-field="repository" placeholder="https://github.com/acme/plugin" />
              </label>
              <label class="plug-field">
                <span>Icon URL</span>
                <input data-field="icon" placeholder="https://example.com/icon.png" />
              </label>
              <label class="plug-field">
                <span>OS</span>
                <input data-field="os" placeholder="macos, windows, linux" />
              </label>
              <label class="plug-field">
                <span>Network hosts</span>
                <input data-field="network" placeholder="api.example.com" />
              </label>
              <label class="plug-check">
                <input data-field="filesystem" type="checkbox" />
                <span>Reads files</span>
              </label>
              <label class="plug-check">
                <input data-field="shell" type="checkbox" />
                <span>Runs shell commands</span>
              </label>
              <label class="plug-check">
                <input data-field="featured" type="checkbox" />
                <span>Featured</span>
              </label>
            </div>
          </article>
        </template>
      </div>

      <Title>Maintain plugins · Orbt</Title>
      <Meta name="robots" content="noindex, nofollow" />
    </main>
  )
}
