/**
 * The maintainer list (routes/bugs/admin.tsx) on a static page. It reads and changes reports through
 * /api/bugs with the token the maintainer enters; the token stays in sessionStorage.
 */

type Report = {
  id: string
  title: string
  details: string
  email?: string
  version?: string
  os?: string
  source?: string
  url?: string
  status: "open" | "closed"
  createdAt: string
}

const TOKEN_KEY = "orbt.bugs.token"

export function mount(root: HTMLElement) {
  const form = root.querySelector("[data-token-form]")
  const input = root.querySelector<HTMLInputElement>("[data-token]")
  const status = root.querySelector<HTMLElement>("[data-admin-status]")
  const list = root.querySelector<HTMLElement>("[data-admin-list]")
  const template = root.querySelector<HTMLTemplateElement>("[data-admin-entry]")
  const search = root.querySelector<HTMLInputElement>("[data-search]")
  const filter = root.querySelector<HTMLSelectElement>("[data-status]")
  const exportButton = root.querySelector<HTMLButtonElement>("[data-export]")
  if (!(form instanceof HTMLFormElement) || !input || !status || !list || !template) return

  let token = sessionStorage.getItem(TOKEN_KEY) ?? ""
  let reports: Report[] = []
  input.value = token

  const say = (message: string, kind?: "error") => {
    status.textContent = message
    status.dataset.kind = kind ?? ""
  }
  const request = (url: string, init?: RequestInit) =>
    fetch(url, {
      ...init,
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
        ...(init?.body ? { "content-type": "application/json" } : {}),
      },
    })

  const visible = () => {
    const text = search?.value.trim().toLowerCase() ?? ""
    const status = filter?.value ?? "all"
    return reports.filter((report) => {
      if (status !== "all" && report.status !== status) return false
      if (!text) return true
      return [report.title, report.details, report.version, report.os, report.source, report.email]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(text)
    })
  }
  const renderVisible = () => render(list, template, visible())

  const load = async () => {
    if (!token) {
      say("Enter the maintainer token to read reports.")
      return
    }

    const response = await request("/api/bugs").catch(() => undefined)
    if (!response) {
      say("The Orbt site could not be reached. Try again.", "error")
      return
    }
    const body: unknown = await response.json().catch(() => undefined)
    if (!response.ok) {
      say(message(body) ?? `Reports could not load (${response.status}).`, "error")
      return
    }

    reports = reportsIn(body)
    renderVisible()
    const source = sourceIn(body)
    say(
      `${reports.length} ${reports.length === 1 ? "report" : "reports"} from ${source === "mongodb" ? "MongoDB" : "the local file"}.`,
    )
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault()
    token = input.value.trim()
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    void load()
  })

  list.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest("button")
    const entry = event.target.closest<HTMLElement>("[data-entry]")
    const id = entry?.dataset.id
    if (!button || !id) return

    if (button.hasAttribute("data-toggle")) {
      const next = entry.dataset.status === "open" ? "closed" : "open"
      void request("/api/bugs", {
        method: "PATCH",
        body: JSON.stringify({ id, status: next }),
      }).then((response) => (response.ok ? load() : say("The status was not changed.", "error")))
      return
    }

    if (button.hasAttribute("data-remove") && confirm("Delete this report? This cannot be undone.")) {
      void request(`/api/bugs?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((response) =>
        response.ok ? load() : say("The report was not deleted.", "error"),
      )
    }
  })

  search?.addEventListener("input", renderVisible)
  filter?.addEventListener("change", renderVisible)

  exportButton?.addEventListener("click", () => {
    const rows = visible()
    if (!rows.length) {
      say("No reports match the current filters.")
      return
    }

    const file = new Blob([csv(rows)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(file)
    const link = document.createElement("a")
    link.href = url
    link.download = `orbt-bugs-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    say(`Exported ${rows.length} ${rows.length === 1 ? "report" : "reports"}.`)
  })

  if (token) void load()
}

export default mount

function render(list: HTMLElement, template: HTMLTemplateElement, reports: Report[]) {
  if (!reports.length) {
    list.replaceChildren(note("No reports yet."))
    return
  }

  list.replaceChildren(...reports.map((report) => card(template, report)))
}

function card(template: HTMLTemplateElement, report: Report) {
  const node = template.content.firstElementChild?.cloneNode(true)
  if (!(node instanceof HTMLElement)) return note(report.title)

  node.dataset.id = report.id
  node.dataset.status = report.status
  set(node, "[data-entry-title]", report.title)
  set(node, "[data-entry-state]", report.status === "open" ? "Open" : "Closed")
  set(
    node,
    "[data-entry-meta]",
    [
      report.version && `v${report.version}`,
      report.os,
      report.source && `from ${report.source}`,
      report.email && `reply to ${report.email}`,
      date(report.createdAt),
    ]
      .filter(Boolean)
      .join(" · "),
  )
  set(node, "[data-entry-details]", report.details)
  set(node, "[data-toggle]", report.status === "open" ? "Close" : "Reopen")

  return node
}

function csv(reports: Report[]) {
  const columns = ["id", "title", "details", "email", "version", "os", "source", "url", "status", "createdAt"] as const
  return [columns.join(","), ...reports.map((report) => columns.map((column) => cell(report[column])).join(","))].join(
    "\n",
  )
}

function cell(value: string | undefined) {
  if (!value) return ""
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function note(message: string) {
  const node = document.createElement("p")
  node.className = "bug-note"
  node.textContent = message
  return node
}

function set(root: HTMLElement, selector: string, text: string) {
  const node = root.querySelector(selector)
  if (node) node.textContent = text
}

function date(value: string) {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString()
}

function reportsIn(body: unknown): Report[] {
  if (typeof body !== "object" || body === null || !("bugs" in body)) return []
  const value = (body as { bugs: unknown }).bugs
  if (!Array.isArray(value)) return []

  return value.flatMap((item): Report[] => {
    if (typeof item !== "object" || item === null) return []
    const entry = item as Record<string, unknown>
    if (typeof entry.id !== "string" || typeof entry.title !== "string" || typeof entry.details !== "string") return []
    if (typeof entry.createdAt !== "string") return []
    const status = entry.status
    if (status !== "open" && status !== "closed") return []

    return [
      {
        id: entry.id,
        title: entry.title,
        details: entry.details,
        status,
        createdAt: entry.createdAt,
        email: text(entry.email),
        version: text(entry.version),
        os: text(entry.os),
        source: text(entry.source),
        url: text(entry.url),
      },
    ]
  })
}

function text(value: unknown) {
  return typeof value === "string" && value ? value : undefined
}

function sourceIn(body: unknown) {
  if (typeof body !== "object" || body === null || !("source" in body)) return undefined
  const value = (body as { source: unknown }).source
  return typeof value === "string" ? value : undefined
}

function message(body: unknown) {
  if (typeof body !== "object" || body === null || !("message" in body)) return undefined
  const value = (body as { message: unknown }).message
  return typeof value === "string" ? value : undefined
}
