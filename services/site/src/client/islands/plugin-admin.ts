/**
 * The maintainer form (routes/plugins/admin.tsx) on a static page. It reads and writes the registry
 * through /api/plugins with the token the maintainer enters; the token stays in sessionStorage and is
 * never part of the page.
 */

type Entry = Record<string, unknown>

const TOKEN_KEY = "orbt.plugins.token"

export function mount(root: HTMLElement) {
  const form = root.querySelector<HTMLFormElement>("[data-token-form]")
  const input = root.querySelector<HTMLInputElement>("[data-token]")
  const status = root.querySelector<HTMLElement>("[data-admin-status]")
  const list = root.querySelector<HTMLElement>("[data-admin-list]")
  const template = root.querySelector<HTMLTemplateElement>("[data-admin-entry]")
  const add = root.querySelector<HTMLButtonElement>("[data-add]")
  const save = root.querySelector<HTMLButtonElement>("[data-save]")
  if (!form || !input || !status || !list || !template || !add || !save) return

  let token = sessionStorage.getItem(TOKEN_KEY) ?? ""
  input.value = token

  const say = (message: string, kind: "info" | "error" = "info") => {
    status.textContent = message
    status.dataset.kind = kind
  }

  const call = async (method: "GET" | "POST", body?: unknown) => {
    const response = await fetch("/api/plugins", {
      method,
      headers: {
        authorization: "Bearer " + token,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const payload = (await response.json().catch(() => ({}))) as {
      message?: string
      plugins?: Entry[]
      source?: string
      issues?: { path?: (string | number)[]; message?: string }[]
    }
    if (!response.ok) {
      const issues = payload.issues
        ?.slice(0, 3)
        .map((issue) => (issue.path ?? []).join(".") + " " + (issue.message ?? ""))
        .join(", ")
      throw new Error(issues || payload.message || "Request failed (" + response.status + ")")
    }
    return payload
  }

  const load = async () => {
    if (!token) {
      say("Enter the maintainer token to edit the registry.")
      return
    }
    try {
      const payload = await call("GET")
      list.replaceChildren()
      for (const plugin of payload.plugins ?? []) append(plugin)
      const count = list.children.length
      say("Loaded " + count + " listing" + (count === 1 ? "" : "s") + " from " + (payload.source ?? "the registry") + ".")
    } catch (cause) {
      say(cause instanceof Error ? cause.message : String(cause), "error")
    }
  }

  const append = (plugin: Entry = {}) => {
    const node = template.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined
    if (!node) return
    for (const field of node.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-field]")) {
      const key = field.dataset.field ?? ""
      const value = plugin[key]
      if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = value === true
      else field.value = Array.isArray(value) ? value.join(", ") : value == null ? "" : String(value)
    }
    const title = node.querySelector<HTMLElement>("[data-entry-title]")
    const name = node.querySelector<HTMLInputElement>('[data-field="name"]')
    const sync = () => {
      if (title && name) title.textContent = name.value.trim() || "New plugin"
    }
    name?.addEventListener("input", sync)
    sync()
    node.querySelector("[data-remove]")?.addEventListener("click", () => {
      node.remove()
      say("Removed a listing. Save to write the change.")
    })
    list.append(node)
  }

  const collect = (): Entry[] =>
    [...list.querySelectorAll<HTMLElement>("[data-entry]")].map((node) => {
      const field = (key: string) =>
        node.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-field="' + key + '"]')
      const text = (key: string) => field(key)?.value.trim() ?? ""
      const checked = (key: string) => (field(key) as HTMLInputElement | null)?.checked ?? false
      const words = (key: string) =>
        text(key)
          .split(",")
          .map((word) => word.trim())
          .filter(Boolean)

      return {
        id: text("id"),
        name: text("name"),
        summary: text("summary"),
        package: text("package"),
        version: text("version"),
        publisher: text("publisher"),
        categories: words("categories"),
        ...(text("description") ? { description: text("description") } : {}),
        ...(text("homepage") ? { homepage: text("homepage") } : {}),
        ...(text("repository") ? { repository: text("repository") } : {}),
        ...(text("icon") ? { icon: text("icon") } : {}),
        ...(words("os").length ? { os: words("os") } : {}),
        ...(words("network").length || checked("filesystem") || checked("shell")
          ? {
              permissions: {
                network: words("network"),
                filesystem: checked("filesystem"),
                shell: checked("shell"),
              },
            }
          : {}),
        ...(checked("featured") ? { featured: true } : {}),
      }
    })

  form.addEventListener("submit", (event) => {
    event.preventDefault()
    token = input.value.trim()
    sessionStorage.setItem(TOKEN_KEY, token)
    void load()
  })

  add.addEventListener("click", () => append())

  save.addEventListener("click", () => {
    if (!token) {
      say("Enter the maintainer token first.", "error")
      return
    }
    save.disabled = true
    void call("POST", { plugins: collect() })
      .then((payload) => say("Saved to " + (payload.source ?? "the registry") + "."))
      .catch((cause: unknown) => say(cause instanceof Error ? cause.message : String(cause), "error"))
      .finally(() => {
        save.disabled = false
      })
  })

  if (token) void load()
}

export default mount
