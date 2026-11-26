const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const forbidden = /[<>:"|?*\u0000-\u001f\u007f]/

/**
 * Turns an upload path into a safe repository path, or returns undefined when it must be rejected.
 * Rejects absolute paths, traversal, control characters, Windows device names and trailing dots.
 */
export function safePath(input: string): string | undefined {
  const normalized = input.replaceAll("\\", "/").normalize("NFC").trim()
  if (!normalized || normalized.length > 240) return
  if (normalized.startsWith("/")) return

  const parts: string[] = []
  for (const raw of normalized.split("/")) {
    const part = raw.trim()
    if (!part || part === ".") continue
    if (part === ".." || part.length > 100) return
    if (forbidden.test(part)) return
    if (part.endsWith(".")) return
    if (reserved.test(part.split(".")[0] ?? "")) return
    parts.push(part)
  }

  if (parts.length === 0) return
  return parts.join("/")
}

/**
 * Dependencies, VCS metadata and build output never belong in an upload or a clone archive.
 * A folder the browser picked often carries node_modules, which would blow the file limit.
 */
const ignored = new Set([
  ".cache",
  ".git",
  ".hg",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".svn",
  ".turbo",
  ".venv",
  "__pycache__",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "out",
  "target",
  "venv",
])

export function ignoredPath(input: string): boolean {
  return input
    .replaceAll("\\", "/")
    .split("/")
    .filter(Boolean)
    .some((part) => ignored.has(part.toLowerCase()) || part === ".DS_Store" || (part.startsWith(".env") && !part.endsWith(".example")))
}

export function slugify(input: string): string {
  const slug = input
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return slug || "project"
}

const text = new Set([
  "c",
  "cc",
  "cfg",
  "conf",
  "css",
  "csv",
  "env",
  "go",
  "h",
  "hpp",
  "html",
  "ini",
  "java",
  "js",
  "json",
  "jsx",
  "kt",
  "lock",
  "lua",
  "md",
  "mdx",
  "mjs",
  "php",
  "pl",
  "proto",
  "py",
  "rb",
  "rs",
  "scss",
  "sh",
  "sql",
  "svg",
  "swift",
  "toml",
  "ts",
  "tsx",
  "txt",
  "xml",
  "yaml",
  "yml",
  "zig",
])

const mimes: Record<string, string> = {
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  pdf: "application/pdf",
  png: "image/png",
  webp: "image/webp",
  zip: "application/zip",
}

export function extensionOf(file: string): string {
  const dot = file.lastIndexOf(".")
  return dot === -1 ? "" : file.slice(dot + 1).toLowerCase()
}

export function isText(file: string): boolean {
  return text.has(extensionOf(file))
}

/** Detects a MIME type for storage metadata. Serving always uses octet-stream regardless. */
export function mimeOf(file: string): string {
  return mimes[extensionOf(file)] ?? (isText(file) ? "text/plain" : "application/octet-stream")
}
