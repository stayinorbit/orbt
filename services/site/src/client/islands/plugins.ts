/**
 * The public plugin list (routes/plugins/index.tsx) on a static page. It reads /plugins.json so a new
 * listing appears without a deploy, and builds every card from text, never from HTML.
 */

type Plugin = {
  id: string
  name: string
  summary: string
  package: string
  version: string
  publisher: string
  categories: string[]
  repository?: string
  icon?: string
  featured?: boolean
}

export function mount(root: HTMLElement) {
  void load(root)
}

export default mount

async function load(root: HTMLElement) {
  try {
    const response = await fetch("/plugins.json", { headers: { accept: "application/json" } })
    if (!response.ok) throw new Error(String(response.status))
    const body: unknown = await response.json()
    const plugins = read(body)
    render(root, plugins)
  } catch {
    root.replaceChildren(note("Plugins could not load. Try again in a moment."))
  }
}

function read(body: unknown): Plugin[] {
  if (typeof body !== "object" || body === null || !("plugins" in body)) return []
  const value = (body as { plugins: unknown }).plugins
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (typeof item !== "object" || item === null) return []
    const entry = item as Record<string, unknown>
    if (typeof entry.id !== "string" || typeof entry.name !== "string") return []
    if (typeof entry.summary !== "string" || typeof entry.package !== "string") return []
    if (typeof entry.version !== "string" || typeof entry.publisher !== "string") return []
    return [
      {
        id: entry.id,
        name: entry.name,
        summary: entry.summary,
        package: entry.package,
        version: entry.version,
        publisher: entry.publisher,
        categories: Array.isArray(entry.categories)
          ? entry.categories.filter((category): category is string => typeof category === "string")
          : [],
        repository: typeof entry.repository === "string" ? entry.repository : undefined,
        icon: typeof entry.icon === "string" ? entry.icon : undefined,
        featured: entry.featured === true,
      },
    ]
  })
}

function render(root: HTMLElement, plugins: Plugin[]) {
  if (!plugins.length) {
    root.replaceChildren(note("No plugins are listed yet."))
    return
  }

  const featured = plugins.filter((plugin) => plugin.featured)
  const rest = plugins.filter((plugin) => !plugin.featured)
  const sections: HTMLElement[] = []

  if (featured.length) sections.push(section("Featured", featured))
  if (rest.length) sections.push(section(featured.length ? "All plugins" : "Plugins", rest))
  root.replaceChildren(...sections)
}

function section(title: string, plugins: Plugin[]) {
  const node = document.createElement("section")
  node.className = "plug-section"

  const heading = document.createElement("h2")
  heading.className = "plug-section-title"
  heading.textContent = title

  const grid = document.createElement("div")
  grid.className = "plug-grid"
  grid.append(...plugins.map(card))

  node.append(heading, grid)
  return node
}

function card(plugin: Plugin) {
  const node = document.createElement("article")
  node.className = "plug-card"

  const mark = document.createElement("div")
  mark.className = "plug-mark"
  if (plugin.icon && isHttp(plugin.icon)) {
    const image = document.createElement("img")
    image.src = plugin.icon
    image.alt = ""
    image.loading = "lazy"
    mark.append(image)
  } else {
    mark.textContent = plugin.name.slice(0, 1).toUpperCase()
  }

  const body = document.createElement("div")
  body.className = "plug-body"

  const name = document.createElement("h3")
  name.className = "plug-name"
  name.textContent = plugin.name

  const summary = document.createElement("p")
  summary.className = "plug-summary"
  summary.textContent = plugin.summary

  const meta = document.createElement("p")
  meta.className = "plug-meta"
  meta.textContent = plugin.publisher + " · v" + plugin.version

  body.append(name, summary, meta)

  if (plugin.categories.length) {
    const tags = document.createElement("ul")
    tags.className = "plug-tags"
    for (const category of plugin.categories) {
      const tag = document.createElement("li")
      tag.textContent = category
      tags.append(tag)
    }
    body.append(tags)
  }

  if (plugin.repository && isHttp(plugin.repository)) {
    const link = document.createElement("a")
    link.className = "plug-link"
    link.href = plugin.repository
    link.target = "_blank"
    link.rel = "noreferrer"
    link.textContent = "Source"
    body.append(link)
  }

  node.append(mark, body)
  return node
}

function note(message: string) {
  const node = document.createElement("p")
  node.className = "plug-note"
  node.textContent = message
  return node
}

function isHttp(value: string) {
  return value.startsWith("https://") || value.startsWith("http://") || value.startsWith("data:image/")
}
