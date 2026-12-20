export type TextCommand = {
  /** The range of the original text to replace. */
  readonly start: number
  readonly end: number
  readonly text: string
  readonly selectionStart: number
  readonly selectionEnd: number
}

/** The whole lines a selection touches. A selection ending at a line start does not include that empty line. */
export function selectedLineRange(text: string, start: number, end: number) {
  const first = lineStart(text, start)
  const lastStart = lineStart(text, end)
  const last = end > start && end === lastStart ? lastStart - 1 : lineEnd(text, end)

  return { start: first, end: Math.max(first, last) }
}

export function indentLines(text: string, start: number, end: number, outdent: boolean): TextCommand {
  const range = selectedLineRange(text, start, end)
  const lines = text.slice(range.start, range.end).split("\n")
  const next = lines.map((line) => (outdent ? removeIndent(line) : `  ${line}`))
  const replacement = next.join("\n")

  return {
    start: range.start,
    end: range.end,
    text: replacement,
    selectionStart: range.start,
    selectionEnd: range.start + replacement.length,
  }
}

export function lineComment(language: string) {
  if (language === "python" || language === "ruby" || language === "bash" || language === "yaml" || language === "toml")
    return "#"

  if (language === "sql") return "--"

  return "//"
}

export function toggleLineComments(text: string, start: number, end: number, language: string): TextCommand {
  const range = selectedLineRange(text, start, end)
  const lines = text.slice(range.start, range.end).split("\n")
  const token = lineComment(language)
  const commented = lines.every((line) => line.trimStart().startsWith(token))

  const next = lines.map((line) => {
    if (commented) {
      const indent = line.slice(0, line.length - line.trimStart().length)
      const body = line.slice(indent.length + token.length)

      return indent + (body.startsWith(" ") ? body.slice(1) : body)
    }

    const indent = line.slice(0, line.length - line.trimStart().length)

    return `${indent}${token} ${line.slice(indent.length)}`
  })

  const replacement = next.join("\n")

  return {
    start: range.start,
    end: range.end,
    text: replacement,
    selectionStart: range.start,
    selectionEnd: range.start + replacement.length,
  }
}

export function moveLines(text: string, start: number, end: number, direction: -1 | 1): TextCommand | undefined {
  const range = selectedLineRange(text, start, end)
  const block = text.slice(range.start, range.end)

  if (direction === -1) {
    if (range.start === 0) return undefined

    const previousStart = lineStart(text, range.start - 1)
    const previous = text.slice(previousStart, range.start - 1)
    const replacement = `${block}\n${previous}`

    return {
      start: previousStart,
      end: range.end,
      text: replacement,
      selectionStart: previousStart,
      selectionEnd: previousStart + block.length,
    }
  }

  if (range.end >= text.length) return undefined

  const nextStart = range.end + 1
  const nextEnd = lineEnd(text, nextStart)
  const next = text.slice(nextStart, nextEnd)
  const replacement = `${next}\n${block}`
  const selectionStart = range.start + next.length + 1

  return {
    start: range.start,
    end: nextEnd,
    text: replacement,
    selectionStart,
    selectionEnd: selectionStart + block.length,
  }
}

export function duplicateLines(text: string, start: number, end: number): TextCommand {
  const range = selectedLineRange(text, start, end)
  const block = text.slice(range.start, range.end)

  return {
    start: range.end,
    end: range.end,
    text: `\n${block}`,
    selectionStart: range.end + 1,
    selectionEnd: range.end + 1 + block.length,
  }
}

/** The word under the caret, or the current selection, and the next matching occurrence. */
export function nextOccurrence(text: string, start: number, end: number) {
  const needle = start === end ? wordAt(text, start) : text.slice(start, end)

  if (!needle) return undefined

  const from = end
  const after = text.indexOf(needle, from)
  const at = after === -1 ? text.indexOf(needle) : after

  if (at === -1) return undefined

  return { start: at, end: at + needle.length }
}

/** The columns where vertical indent guides sit for a line's leading whitespace. */
export function indentGuideColumns(text: string, size = 2) {
  let columns = 0

  for (const character of text) {
    if (character === " ") columns++
    else if (character === "\t") columns += size - (columns % size)
    else break
  }

  const guides: number[] = []

  for (let column = size; column <= columns; column += size) guides.push(column)

  return guides
}

/** The matching bracket around `offset`, preferring the character at the caret. */
export function matchingBracket(text: string, offset: number) {
  const atCaret = text[offset]
  const startIndex = atCaret !== undefined && bracketPair(atCaret) ? offset : offset - 1

  if (startIndex < 0) return undefined

  const character = text[startIndex]
  const pair = bracketPair(character)

  if (!pair) return undefined

  if (character === pair.open) {
    let depth = 0

    for (let index = startIndex; index < text.length; index++) {
      if (text[index] === pair.open) depth++
      else if (text[index] === pair.close) {
        depth--

        if (depth === 0) return { open: startIndex, close: index }
      }
    }

    return undefined
  }

  let depth = 0

  for (let index = startIndex; index >= 0; index--) {
    if (text[index] === pair.close) depth++
    else if (text[index] === pair.open) {
      depth--

      if (depth === 0) return { open: index, close: startIndex }
    }
  }

  return undefined
}

/** Home goes to the first non-whitespace character, then to the line start when already there. */
export function smartHome(text: string, offset: number) {
  const start = lineStart(text, offset)
  const first = start + (text.slice(start).match(/^\s*/)?.[0].length ?? 0)

  return offset === first ? start : first
}

function bracketPair(character: string) {
  if (character === "(" || character === ")") return { open: "(", close: ")" }

  if (character === "[" || character === "]") return { open: "[", close: "]" }

  if (character === "{" || character === "}") return { open: "{", close: "}" }

  return undefined
}

function wordAt(text: string, offset: number) {
  const before = /[\w$]+$/.exec(text.slice(0, offset))?.[0] ?? ""
  const after = /^[\w$]+/.exec(text.slice(offset))?.[0] ?? ""

  return before + after
}

function removeIndent(line: string) {
  if (line.startsWith("\t")) return line.slice(1)

  return line.replace(/^ {1,2}/, "")
}

function lineStart(text: string, offset: number) {
  return offset <= 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1
}

function lineEnd(text: string, offset: number) {
  const at = text.indexOf("\n", offset)

  return at === -1 ? text.length : at
}
