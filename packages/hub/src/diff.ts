export type DiffLine = { kind: "same" | "add" | "remove"; text: string }

export type FileChange = {
  path: string
  status: "added" | "removed" | "changed" | "same"
  before?: string
  after?: string
}

/** Compares two version file lists by path and content hash. */
export function compareFiles(
  base: Array<{ path: string; blobHash: string }>,
  next: Array<{ path: string; blobHash: string }>,
): FileChange[] {
  const before = new Map(base.map((file) => [file.path, file.blobHash]))
  const after = new Map(next.map((file) => [file.path, file.blobHash]))
  return [...new Set([...before.keys(), ...after.keys()])].sort().map((path) => {
    const old = before.get(path)
    const now = after.get(path)
    if (old === undefined) return { path, status: "added" as const }
    if (now === undefined) return { path, status: "removed" as const }
    return { path, status: old === now ? ("same" as const) : ("changed" as const) }
  })
}

const contextLines = 3
const maxCells = 1_000_000
const maxPreviewLines = 400

/**
 * A line diff with three lines of context around each change. Very large files fall back
 * to "the whole file changed" instead of an O(n*m) table.
 */
export function diffLines(before: string, after: string): { lines: DiffLine[]; truncated: boolean } {
  // A final newline is punctuation, not a line; ignore it so diffs end on real content.
  const old = (before.endsWith("\n") ? before.slice(0, -1) : before).split("\n")
  const now = (after.endsWith("\n") ? after.slice(0, -1) : after).split("\n")

  let start = 0
  while (start < old.length && start < now.length && old[start] === now[start]) start++
  let end = 0
  while (end < old.length - start && end < now.length - start && old[old.length - 1 - end] === now[now.length - 1 - end]) end++

  const oldMiddle = old.slice(start, old.length - end)
  const nowMiddle = now.slice(start, now.length - end)
  if (oldMiddle.length === 0 && nowMiddle.length === 0) return { lines: [], truncated: false }
  if (oldMiddle.length * nowMiddle.length > maxCells) {
    const lines: DiffLine[] = [
      ...oldMiddle.slice(0, maxPreviewLines).map((text) => ({ kind: "remove" as const, text })),
      ...nowMiddle.slice(0, maxPreviewLines).map((text) => ({ kind: "add" as const, text })),
    ]
    return { lines, truncated: true }
  }

  const lines: DiffLine[] = old
    .slice(Math.max(0, start - contextLines), start)
    .map((text) => ({ kind: "same" as const, text }))
  lines.push(...walk(oldMiddle, nowMiddle), ...old.slice(old.length - end, old.length - end + contextLines).map((text) => ({ kind: "same" as const, text })))
  return { lines, truncated: false }
}

/** Longest-common-subsequence walk over the changed middle of two files. */
function walk(old: string[], now: string[]): DiffLine[] {
  const table = Array.from({ length: old.length + 1 }, () => new Uint32Array(now.length + 1))
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = now.length - 1; j >= 0; j--) {
      table[i][j] = old[i] === now[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }

  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < old.length && j < now.length) {
    if (old[i] === now[j]) {
      lines.push({ kind: "same", text: old[i] })
      i++
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      lines.push({ kind: "remove", text: old[i++] })
    } else {
      lines.push({ kind: "add", text: now[j++] })
    }
  }
  while (i < old.length) lines.push({ kind: "remove", text: old[i++] })
  while (j < now.length) lines.push({ kind: "add", text: now[j++] })
  return lines
}
