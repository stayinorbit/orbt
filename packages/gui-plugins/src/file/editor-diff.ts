export type DiffRow = {
  readonly kind: "context" | "add" | "remove"
  readonly text: string
  readonly oldLine: number | undefined
  readonly newLine: number | undefined
}

/** One contiguous block of removed lines, anchored where the new file continues. */
export type RemovedRun = {
  readonly line: number
  readonly lines: readonly string[]
}

/** One contiguous changed block, as 0-based line ranges in the before and after texts. */
export type DiffHunk = {
  readonly oldStart: number
  readonly oldCount: number
  readonly newStart: number
  readonly newCount: number
}

export type ContentDiff = {
  readonly rows: readonly DiffRow[]
  readonly added: number
  readonly removed: number
  readonly addedLines: ReadonlySet<number>
  /** New-file line numbers where a removal landed, for red gutter markers. */
  readonly removedLines: ReadonlySet<number>
  /** Every removed block with its text, for the red inline stripe. */
  readonly removedRuns: readonly RemovedRun[]
  /** Every changed block, so each one can be accepted or rejected on its own. */
  readonly hunks: readonly DiffHunk[]
}

/** Above this many LCS cells a full diff would cost more than the edit it describes; fall back to a block diff. */
const MAX_LCS_CELLS = 2_000_000

const CONTEXT_LINES = 3

const countChanges = (rows: readonly DiffRow[]) => {
  const addedLines = new Set<number>()
  const removedRuns: RemovedRun[] = []
  const hunks: DiffHunk[] = []
  let added = 0
  let removed = 0
  let pendingRemoved: string[] = []
  let lastNewLine = 0
  let oldIndex = 0
  let newIndex = 0
  let openHunk: { oldStart: number; oldCount: number; newStart: number; newCount: number } | undefined

  const flushRemoved = (line: number) => {
    if (pendingRemoved.length === 0) return

    removedRuns.push({ line: Math.max(1, line), lines: pendingRemoved })
    pendingRemoved = []
  }

  const flushHunk = () => {
    if (!openHunk) return

    hunks.push(openHunk)
    openHunk = undefined
  }

  for (const row of rows) {
    if (row.kind === "remove") {
      removed++
      pendingRemoved.push(row.text)
      openHunk ??= { oldStart: oldIndex, oldCount: 0, newStart: newIndex, newCount: 0 }
      openHunk.oldCount++
      oldIndex++

      continue
    }

    // A removal block is anchored at the next line the new file keeps.
    flushRemoved(row.newLine ?? lastNewLine + 1)

    if (row.kind === "add") {
      added++
      addedLines.add(row.newLine!)
      openHunk ??= { oldStart: oldIndex, oldCount: 0, newStart: newIndex, newCount: 0 }
      openHunk.newCount++
      newIndex++
    } else {
      flushHunk()
      oldIndex++
      newIndex++
    }

    if (row.newLine !== undefined) lastNewLine = row.newLine
  }

  flushRemoved(lastNewLine + 1)
  flushHunk()

  // A removal after the file's last line still needs a line to paint on.
  const removedLines = new Set(removedRuns.map((run) => run.line))

  return { added, removed, addedLines, removedLines, removedRuns, hunks }
}

/** Accept folds one hunk out of the pending diff; reject also restores its old lines in the new text. */
export function reviewHunk(before: string, after: string, hunk: DiffHunk, action: "accept" | "reject") {
  const oldLines = before.split("\n")
  const newLines = after.split("\n")

  if (action === "reject")
    return {
      before,
      after: replaceLines(
        newLines,
        hunk.newStart,
        hunk.newCount,
        oldLines.slice(hunk.oldStart, hunk.oldStart + hunk.oldCount),
      ),
    }

  return {
    before: replaceLines(
      oldLines,
      hunk.oldStart,
      hunk.oldCount,
      newLines.slice(hunk.newStart, hunk.newStart + hunk.newCount),
    ),
    after,
  }
}

const replaceLines = (lines: readonly string[], start: number, count: number, chunk: readonly string[]) =>
  [...lines.slice(0, start), ...chunk, ...lines.slice(start + count)].join("\n")

/** Only paint a few lines around each change; a whole file of context is noise in a review panel. */
function trimContext(rows: readonly DiffRow[]): DiffRow[] {
  const keep = new Set<number>()

  rows.forEach((row, index) => {
    if (row.kind === "context") return

    for (let i = Math.max(0, index - CONTEXT_LINES); i <= Math.min(rows.length - 1, index + CONTEXT_LINES); i++)
      keep.add(i)
  })

  const out: DiffRow[] = []
  let skipped = false

  rows.forEach((row, index) => {
    if (!keep.has(index)) {
      skipped = true

      return
    }

    if (skipped) {
      out.push({ kind: "context", text: "…", oldLine: undefined, newLine: undefined })
      skipped = false
    }

    out.push(row)
  })

  return out
}

function blockDiff(before: string, after: string): ContentDiff {
  const oldLines = before.split("\n")
  const newLines = after.split("\n")
  const limit = Math.min(oldLines.length, newLines.length)
  let prefix = 0

  while (prefix < limit && oldLines[prefix] === newLines[prefix]) prefix++

  let suffix = 0

  while (suffix < limit - prefix && oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix])
    suffix++

  const rows: DiffRow[] = []

  for (let index = 0; index < prefix; index++)
    rows.push({ kind: "context", text: oldLines[index], oldLine: index + 1, newLine: index + 1 })

  for (let index = prefix; index < oldLines.length - suffix; index++)
    rows.push({ kind: "remove", text: oldLines[index], oldLine: index + 1, newLine: undefined })

  for (let index = prefix; index < newLines.length - suffix; index++)
    rows.push({ kind: "add", text: newLines[index], oldLine: undefined, newLine: index + 1 })

  for (let index = oldLines.length - suffix; index < oldLines.length; index++)
    rows.push({ kind: "context", text: oldLines[index], oldLine: index + 1, newLine: index + 1 })

  return { rows, ...countChanges(rows) }
}

/** A line-level diff with old/new line numbers, the same shape the review panel shows. */
export function contentDiff(before: string, after: string): ContentDiff {
  const oldLines = before.split("\n")
  const newLines = after.split("\n")

  if (oldLines.length * newLines.length > MAX_LCS_CELLS) return blockDiff(before, after)

  const n = oldLines.length
  const m = newLines.length
  const lengths = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--)
      lengths[i][j] =
        oldLines[i] === newLines[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1])
  }

  const rows: DiffRow[] = []
  let i = 0
  let j = 0

  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      rows.push({ kind: "context", text: oldLines[i], oldLine: i + 1, newLine: j + 1 })
      i++
      j++
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      rows.push({ kind: "remove", text: oldLines[i], oldLine: i + 1, newLine: undefined })
      i++
    } else {
      rows.push({ kind: "add", text: newLines[j], oldLine: undefined, newLine: j + 1 })
      j++
    }
  }

  while (i < n) rows.push({ kind: "remove", text: oldLines[i++], oldLine: i, newLine: undefined })

  while (j < m) rows.push({ kind: "add", text: newLines[j++], oldLine: undefined, newLine: j })

  return { rows: trimContext(rows), ...countChanges(rows) }
}
