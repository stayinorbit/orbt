import { Title } from "@solidjs/meta"
import { onMount } from "solid-js"
import { mount } from "~/client/islands/bugs"
import "./bugs.css"

/** The public bug report form. The app and the error page link here with version and OS in the query. */
export default function Bugs() {
  // Production serves this page as static HTML, where the island runs it; the development server hydrates it.
  onMount(() => {
    const root = document.querySelector("[data-bug-form]")
    if (root instanceof HTMLElement) mount(root)
  })

  return (
    <main class="bug-page" data-page="bugs">
      <header class="bug-head">
        <a class="bug-back" href="/">
          Orbt
        </a>
        <h1>Report a bug</h1>
        <p class="bug-lead">
          Tell us what broke and we will look at it. The report goes to the Orbt team and is kept until the bug is
          closed.
        </p>
      </header>

      <form class="bug-form" data-bug-form novalidate>
        <label class="bug-field">
          <span>What went wrong?</span>
          <input
            data-field="title"
            maxlength="120"
            placeholder="The app closes when I open a large session"
            required
          />
        </label>

        <label class="bug-field">
          <span>What did you expect, and what happened?</span>
          <textarea
            data-field="details"
            maxlength="8000"
            placeholder="Steps to reproduce, the error message, and anything else that helps."
            required
            rows="8"
          ></textarea>
        </label>

        <label class="bug-field">
          <span>
            Email <em>optional, only if you want a reply</em>
          </span>
          <input data-field="email" type="email" maxlength="200" autocomplete="email" />
        </label>

        <p class="bug-context" data-context hidden></p>

        <input data-field="version" type="hidden" />
        <input data-field="os" type="hidden" />
        <input data-field="source" type="hidden" />
        <input data-field="url" type="hidden" />

        <div class="bug-actions">
          <button class="bug-button bug-button-primary" type="submit">
            Send report
          </button>
          <p class="bug-status" data-status role="status"></p>
        </div>
      </form>

      <footer class="bug-foot">
        <a href="/plugins">Plugins</a>
        <a href="/bugs/admin">Maintainers</a>
      </footer>

      <Title>Report a bug · Orbt</Title>
    </main>
  )
}
