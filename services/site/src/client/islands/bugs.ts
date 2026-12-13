/**
 * The bug report form (routes/bugs/index.tsx) on a static page. It fills the context the app passed
 * in the query string and posts the report to /api/bugs; nothing about the person is required.
 */

export function mount(root: HTMLElement) {
  const form = root instanceof HTMLFormElement ? root : root.querySelector("form")
  const status = root.querySelector<HTMLElement>("[data-status]")
  const context = root.querySelector<HTMLElement>("[data-context]")
  if (!(form instanceof HTMLFormElement) || !status) return

  const params = new URLSearchParams(location.search)
  const field = (name: string) => {
    const node = root.querySelector(`[data-field="${name}"]`)
    return node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node : undefined
  }
  const set = (name: string, value: string) => {
    const node = field(name)
    if (node) node.value = value
  }
  const value = (name: string) => field(name)?.value.trim() ?? ""

  set("title", params.get("title") ?? "")
  set("version", params.get("version") ?? "")
  set("os", params.get("os") ?? "")
  set("source", params.get("source") ?? "site")
  set("url", params.get("url") ?? location.href)

  const version = params.get("version")
  const os = params.get("os")
  if (context && (version || os)) {
    const parts = [version && `version ${version}`, os && `on ${os}`].filter(Boolean).join(" ")
    context.textContent = `This report includes ${parts}.`
    context.hidden = false
  }

  const say = (message: string, kind?: "error") => {
    status.textContent = message
    status.dataset.kind = kind ?? ""
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault()
    if (!form.reportValidity()) return

    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')
    if (button) button.disabled = true
    say("Sending…")

    try {
      const response = await fetch("/api/bugs", {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({
          title: value("title"),
          details: value("details"),
          email: value("email"),
          version: value("version") || undefined,
          os: value("os") || undefined,
          source: value("source") || undefined,
          url: value("url") || undefined,
        }),
      })
      const body: unknown = await response.json().catch(() => undefined)
      if (!response.ok) {
        say(message(body) ?? `The report was not sent (${response.status}).`, "error")
        if (button) button.disabled = false
        return
      }

      done(root)
    } catch {
      say("The Orbt site could not be reached. Check the connection and try again.", "error")
      if (button) button.disabled = false
    }
  })
}

export default mount

function done(root: HTMLElement) {
  const panel = document.createElement("div")
  panel.className = "bug-done"

  const heading = document.createElement("h2")
  heading.textContent = "Report received"

  const body = document.createElement("p")
  body.textContent = "Thank you. The Orbt team reads every report, and a fix ships in a later release."

  const link = document.createElement("a")
  link.href = "/"
  link.textContent = "Back to Orbt"

  panel.append(heading, body, link)
  root.className = ""
  root.replaceChildren(panel)
}

function message(body: unknown) {
  if (typeof body !== "object" || body === null || !("message" in body)) return undefined
  const value = (body as { message: unknown }).message
  return typeof value === "string" ? value : undefined
}
