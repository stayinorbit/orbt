import { encodeFilePath, getFilename } from "@opencode/util/path"
import type { Files } from "@opencode/plugin/gui"

export function pathToFileUrl(filepath: string): string {
  return `file://${encodeFilePath(filepath)}`
}

/** A file tab id is "//" and the encoded path, so its stored key stays the `file://<path>` it was before plugins. */
export const fileTabId = (file: Files, path: string) => `//${encodeFilePath(file.resolve(path))}`

export const fileTabPath = (file: Files, id: string) => file.resolve(`file:${id}`)

export const isFileTab = (id: string) => id.startsWith("//")

/** The parent folder shown on a tab only when another open tab shares the same filename. */
export function fileTabParent(path: string, siblings: readonly string[]): string | undefined {
  const name = getFilename(path)

  if (!siblings.some((other) => other !== path && getFilename(other) === name)) return undefined
  const slash = path.lastIndexOf("/")

  return slash > 0 ? path.slice(0, slash) : undefined
}

/** The file:// URL the browser pane loads for a workspace file. */
export const workspaceFileUrl = (root: string, path: string) =>
  pathToFileUrl(`${root.replaceAll("\\", "/").replace(/\/+$/, "")}/${path}`)

export function resolveOpenInAppPath(root: string, path: string) {
  if (!path) return root

  if (path.startsWith("skill://")) return path

  const windowsRoot = root.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(root)

  if (path.startsWith("/") || (windowsRoot && path.startsWith("\\")) || /^[A-Za-z]:[\\/]/.test(path)) return path

  if (!root) return path

  const separator = root.includes("\\") ? "\\" : "/"
  const relative = windowsRoot ? path.replace(/^[\\/]+/, "") : path

  return `${root.replace(/[\\/]+$/, "")}${separator}${windowsRoot ? relative.replaceAll(separator === "\\" ? "/" : "\\", separator) : relative}`
}

export function openInAppParentPath(path: string) {
  const value = path.replace(/[\\/]+$/, "")
  const index = Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\"))

  if (index < 0) return path

  if (index === 0) return value.slice(0, 1)

  if (index === 2 && /^[A-Za-z]:/.test(value)) return value.slice(0, 3)

  return value.slice(0, index)
}
