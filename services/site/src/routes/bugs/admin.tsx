import { Meta, Title } from "@solidjs/meta"
import { onMount } from "solid-js"
import { mount } from "~/client/islands/bugs-admin"
import "./bugs.css"

/** The maintainer view. Every request it makes carries the token the maintainer enters. */
export default function BugsAdmin() {
  // As on /bugs: the static build runs the island, the hydrated development page mounts it here.
  onMount(() => {
    const root = document.querySelector("[data-bugs-admin]")
    if (root instanceof HTMLElement) mount(root)
  })

  return (
    <main class="bug-page" data-page="bugs-admin">
      <header class="bug-head">
        <a class="bug-back" href="/bugs">
          Report a bug
        </a>
        <h1>Bug reports</h1>
        <p class="bug-lead">Read what users sent, close a report when it is fixed, or delete one that does not belong.</p>
      </header>

      <div data-bugs-admin>
        <form class="bug-token" data-token-form>
          <label class="bug-field">
            <span>Maintainer token</span>
            <input data-token type="password" autocomplete="current-password" placeholder="BUGS_ADMIN_TOKEN" />
          </label>
          <button class="bug-button" type="submit">
            Unlock
          </button>
        </form>

        <p class="bug-status" data-admin-status role="status"></p>

        <div class="bug-tools">
          <label class="bug-field">
            <span>Search reports</span>
            <input data-search type="search" placeholder="Title, details, version…" />
          </label>
          <label class="bug-field">
            <span>Status</span>
            <select data-status>
              <option value="all">All</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
          </label>
          <button class="bug-button" type="button" data-export>
            Export CSV
          </button>
        </div>

        <div class="bug-list" data-admin-list></div>

        <template data-admin-entry>
          <article class="bug-report" data-entry>
            <header class="bug-report-head">
              <strong data-entry-title></strong>
              <span class="bug-report-state" data-entry-state></span>
            </header>
            <p class="bug-report-meta" data-entry-meta></p>
            <p class="bug-report-details" data-entry-details></p>
            <div class="bug-report-actions">
              <button class="bug-button" type="button" data-toggle></button>
              <button class="bug-button bug-button-quiet" type="button" data-remove>
                Delete
              </button>
            </div>
          </article>
        </template>
      </div>

      <Title>Bug reports · Orbt</Title>
      <Meta name="robots" content="noindex, nofollow" />
    </main>
  )
}
