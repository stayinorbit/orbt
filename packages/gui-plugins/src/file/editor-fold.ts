/** One editor line is exactly this tall unless it wraps. */
export const LINE_HEIGHT = 21

export type FoldBlock = { readonly startLine: number; readonly endLine: number }

export type FoldStore = Record<number, boolean>

export type Folds = Readonly<FoldStore>

/** A visible line: real line number plus its offsets in the real and folded texts. */
export type FoldLine = {
  readonly number: number
  readonly realStart: number
  readonly displayStart: number
  readonly length: number
}

export type FoldLayout = {
  readonly text: string
  readonly lines: readonly FoldLine[]
}

type SourceLine = { readonly text: string }

type Bracket = { readonly char: string; readonly line: number }

type Tag = { readonly name: string; readonly line: number }

/**
 * Foldable blocks, with the closer processed before the opener so `} else {` is both. Brackets inside strings and
 * comments are ignored, so a brace in a string does not open a fold that never closes.
 */
export function foldableBlocks(text: string): FoldBlock[] {
  return foldableBlocksInLines(text.split("\n").map((line) => ({ text: line })))
}

export function foldableBlocksInLines(lines: readonly SourceLine[]): FoldBlock[] {
  const blocks: FoldBlock[] = []
  const brackets: Bracket[] = []
  const tags: Tag[] = []
  let comment = false
  let quote: string | undefined

  lines.forEach(({ text }, index) => {
    const trimmed = text.trim()

    if (trimmed.startsWith("</")) {
      const start = tags.pop()

      if (start && index - start.line >= 2) blocks.push({ startLine: start.line, endLine: index })
    } else if (isTagOpener(trimmed)) {
      tags.push({ name: tagName(trimmed), line: index })
    }

    for (let at = 0; at < text.length; at++) {
      const character = text[at]
      const next = text[at + 1]

      if (comment) {
        if (character === "*" && next === "/") {
          comment = false
          at++
        }

        continue
      }

      if (quote) {
        if (character === "\\") at++
        else if (character === quote) quote = undefined

        continue
      }

      if (character === "/" && next === "/") break

      if (character === "/" && next === "*") {
        comment = true
        at++

        continue
      }

      if (character === '"' || character === "'" || character === "`") {
        quote = character

        continue
      }

      if (character === "{" || character === "(" || character === "[") {
        brackets.push({ char: character, line: index })

        continue
      }

      if (character !== "}" && character !== ")" && character !== "]") continue

      const opener = matchingOpener(character)

      if (brackets[brackets.length - 1]?.char !== opener) continue
      const start = brackets.pop()

      if (start && index - start.line >= 2) blocks.push({ startLine: start.line, endLine: index })
    }
  })

  return blocks
}

function isTagOpener(trimmed: string) {
  return (
    trimmed.startsWith("<") &&
    trimmed.endsWith(">") &&
    !trimmed.startsWith("</") &&
    !trimmed.startsWith("<!") &&
    !trimmed.endsWith("/>") &&
    !trimmed.includes("</")
  )
}

function tagName(trimmed: string) {
  return /^<([^\s/>]+)/.exec(trimmed)?.[1] ?? trimmed
}

function matchingOpener(closer: string) {
  if (closer === "}") return "{"

  if (closer === ")") return "("

  return "["
}

/** Lines hidden by collapsed blocks. The opener and the closer stay visible. */
export function hiddenLines(folds: Folds, blocks: readonly FoldBlock[]): Set<number> {
  const hidden = new Set<number>()

  for (const { startLine, endLine } of blocks) {
    if (!folds[startLine]) continue

    for (let line = startLine + 1; line < endLine; line++) hidden.add(line)
  }

  return hidden
}

/** The folded text and the map between its offsets and the real text. */
export function buildLayout(text: string, hidden: ReadonlySet<number>, previous?: FoldLayout): FoldLayout {
  return buildLayoutFromLines(text.split("\n").map((line) => ({ text: line })), hidden, previous)
}

export function buildLayoutFromLines(
  source: readonly SourceLine[],
  hidden: ReadonlySet<number>,
  previous?: FoldLayout,
): FoldLayout {
  const before = previous ? new Map(previous.lines.map((line) => [line.number, line])) : undefined
  const lines: FoldLine[] = []
  const visible: string[] = []
  let realStart = 0
  let displayStart = 0

  source.forEach(({ text: content }, index) => {
    if (!hidden.has(index)) {
      const number = index + 1
      const prior = before?.get(number)

      const line =
        prior && prior.realStart === realStart && prior.displayStart === displayStart && prior.length === content.length
          ? prior
          : { number, realStart, displayStart, length: content.length }

      lines.push(line)
      visible.push(content)
      displayStart += content.length + 1
    }

    realStart += content.length + 1
  })

  return { text: visible.join("\n"), lines }
}

/** Map an offset in the folded text to an offset in the real text. */
export function displayToReal(layout: FoldLayout, offset: number): number {
  for (let index = layout.lines.length - 1; index >= 0; index--) {
    const line = layout.lines[index]

    if (offset >= line.displayStart) return line.realStart + Math.min(offset - line.displayStart, line.length)
  }

  return 0
}

function lineAt(layout: FoldLayout, offset: number): FoldLine {
  for (let index = layout.lines.length - 1; index >= 0; index--) {
    if (offset >= layout.lines[index].displayStart) return layout.lines[index]
  }

  return layout.lines[0] ?? { number: 1, realStart: 0, displayStart: 0, length: 0 }
}

function newlines(text: string): number {
  let count = 0

  for (const character of text) if (character === "\n") count++

  return count
}

/**
 * `line` is the first real line (0-based) whose identity the edit consumed; `removed` and `inserted` count line breaks.
 * A fold whose opener was consumed is dropped; the others move with their block.
 */
export function shiftFolds(folds: Folds, line: number, removed: number, inserted: number) {
  if (removed === 0 && inserted === 0) return folds

  return Object.fromEntries(
    Object.entries(folds)
      .filter(([key, collapsed]) => collapsed && (Number(key) < line || Number(key) >= line + removed))
      .map(([key]) => {
        const start = Number(key)

        return [start < line ? start : start + inserted - removed, true]
      }),
  ) satisfies Folds
}

export type DisplayEdit = {
  readonly real: string
  readonly display: string
  readonly nextDisplay: string
  readonly layout: FoldLayout
  readonly folds: Folds
}

export type DisplayEditResult = {
  text: string
  caret: number
  displayCaret: number
  folds: Folds
}

/** Apply an edit made against the folded text to the real text, keeping folds and the caret aligned. */
export function editFromDisplay(input: DisplayEdit): DisplayEditResult {
  const { real, display, nextDisplay, layout, folds } = input
  const limit = Math.min(display.length, nextDisplay.length)
  let prefix = 0

  while (prefix < limit && display[prefix] === nextDisplay[prefix]) prefix++

  let suffix = 0

  while (
    suffix < limit - prefix &&
    display[display.length - 1 - suffix] === nextDisplay[nextDisplay.length - 1 - suffix]
  )
    suffix++

  const removed = display.slice(prefix, display.length - suffix)
  const inserted = nextDisplay.slice(prefix, nextDisplay.length - suffix)
  const realPrefix = displayToReal(layout, prefix)
  const realEnd = displayToReal(layout, display.length - suffix)
  const removedLines = newlines(removed)
  const insertedLines = newlines(inserted)
  const start = lineAt(layout, prefix)
  const afterContent = prefix >= start.displayStart + start.length
  const line = afterContent && removedLines + insertedLines > 0 ? start.number : start.number - 1

  return {
    text: real.slice(0, realPrefix) + inserted + real.slice(realEnd),
    caret: realPrefix + inserted.length,
    displayCaret: prefix + inserted.length,
    folds: shiftFolds(folds, line, removedLines, insertedLines),
  }
}
