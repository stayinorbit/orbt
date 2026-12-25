/** One logical line. Object identity is kept across edits so keyed rows survive a keystroke. */
export type EditorLine = { readonly text: string }

export type EditorDocument = {
  readonly text: string
  readonly lines: readonly EditorLine[]
}

export function createEditorDocument(text: string): EditorDocument {
  return { text, lines: text.split("\n").map((line) => ({ text: line })) }
}

/**
 * Splice only the lines an edit touched. Unchanged line objects keep their identity, so a keystroke repaints one row
 * instead of rebuilding the whole file. Falls back to a full split when the edit crosses a line boundary in a way the
 * cheap range cannot describe.
 */
export function updateEditorDocument(previous: EditorDocument, text: string): EditorDocument {
  if (previous.text === text) return previous

  const before = previous.text
  const limit = Math.min(before.length, text.length)
  let prefix = 0

  while (prefix < limit && before[prefix] === text[prefix]) prefix++

  let suffix = 0

  while (suffix < limit - prefix && before[before.length - 1 - suffix] === text[text.length - 1 - suffix]) suffix++

  const oldStart = lineStart(before, prefix)
  const newStart = lineStart(text, prefix)
  const oldEnd = lineEnd(before, before.length - suffix)
  const newEnd = lineEnd(text, text.length - suffix)
  const startLine = newlines(before, oldStart)
  const oldBlock = before.slice(oldStart, oldEnd)
  const newBlock = text.slice(newStart, newEnd)
  const oldCount = oldBlock === "" ? 0 : newlines(oldBlock, oldBlock.length) + 1
  const oldLines = previous.lines.slice(startLine, startLine + oldCount)
  const newTexts = newBlock === "" ? [] : newBlock.split("\n")
  let prefixLines = 0

  while (prefixLines < oldLines.length && prefixLines < newTexts.length && oldLines[prefixLines].text === newTexts[prefixLines])
    prefixLines++
  let suffixLines = 0

  while (
    suffixLines < oldLines.length - prefixLines &&
    suffixLines < newTexts.length - prefixLines &&
    oldLines[oldLines.length - 1 - suffixLines].text === newTexts[newTexts.length - 1 - suffixLines]
  )
    suffixLines++

  const inserted = newTexts.map((text, index) => {
    if (index < prefixLines) return oldLines[index]

    if (index >= newTexts.length - suffixLines) return oldLines[oldLines.length - (newTexts.length - index)]

    return { text }
  })

  const lines = [
    ...previous.lines.slice(0, startLine),
    ...inserted,
    ...previous.lines.slice(startLine + oldCount),
  ]

  if (lines.map((line) => line.text).join("\n") !== text) return createEditorDocument(text)

  return { text, lines: lines.length > 0 ? lines : [{ text: "" }] }
}

/** Start of the line that contains `offset`, where `offset` is a UTF-16 index. */
function lineStart(text: string, offset: number) {
  return offset <= 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1
}

/** End of the line that contains `offset`, excluding its line break. */
function lineEnd(text: string, offset: number) {
  const at = text.indexOf("\n", offset)

  return at === -1 ? text.length : at
}

function newlines(text: string, end: number) {
  let count = 0

  for (let index = 0; index < end; index++) if (text[index] === "\n") count++

  return count
}
