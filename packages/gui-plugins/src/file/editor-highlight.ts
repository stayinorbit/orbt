import { LiveTokenizer, type Lang, type ThemedToken } from "@pierre/highlights"
import { OpenCodeTheme } from "@opencode/ui/context/highlight-theme"
import type { GhostSegment } from "./ghost-text"

export type TokenStyle = (token: ThemedToken) => string

export type EditorPosition = { line: number; character: number }

/** A zero-based UTF-16 position in the document, as `LiveTokenizer.applyEdits` expects. */
export function positionAt(text: string, offset: number): EditorPosition {
  const before = text.slice(0, offset)

  return { line: before.split("\n").length - 1, character: offset - (before.lastIndexOf("\n") + 1) }
}

export function commonEdges(before: string, after: string) {
  const limit = Math.min(before.length, after.length)
  let prefix = 0

  while (prefix < limit && before[prefix] === after[prefix]) prefix++

  let suffix = 0

  while (suffix < limit - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++

  return { prefix, suffix }
}

/**
 * Incremental syntax highlighting for the editor. Colors are always current: only the lines an edit touched are
 * re-tokenized, and the lexer keeps its state across edits so block comments and strings stay correct.
 */
export class EditorHighlighter {
  private live: LiveTokenizer | undefined
  private lang: Lang | undefined
  private text = ""
  private lines: GhostSegment[][] = []

  constructor(private readonly style: TokenStyle) {}

  update(text: string, lang: Lang): readonly GhostSegment[] {
    this.updateLines(text, lang)

    return this.flatten()
  }

  /** One segment list per line. Unchanged lines keep their array identity, so a keystroke repaints one row. */
  updateLines(text: string, lang: Lang): readonly (readonly GhostSegment[])[] {
    if (!this.live || this.lang !== lang) {
      this.live?.dispose()
      this.live = new LiveTokenizer({ lang, theme: OpenCodeTheme, code: text })
      this.lang = lang
      this.text = text
      this.lines = this.allLines()

      return this.lines.slice()
    }

    if (text === this.text) return this.lines

    const { prefix, suffix } = commonEdges(this.text, text)

    const change = this.live.applyEdits([
      {
        range: {
          start: positionAt(this.text, prefix),
          end: positionAt(this.text, this.text.length - suffix),
        },
        newText: text.slice(prefix, text.length - suffix),
      },
    ])

    this.text = text

    for (const range of change.lineChanges) {
      const fresh: GhostSegment[][] = []

      for (let line = range.newStartLine; line < range.newEndLine; line++)
        fresh.push(this.lineSegments(this.live.getLineTokens(line).tokens))

      this.lines.splice(range.newStartLine, range.oldEndLine - range.oldStartLine, ...fresh)
    }

    if (this.lines.length !== this.live.lineCount) this.lines = this.allLines()

    return this.lines.slice()
  }

  dispose() {
    this.live?.dispose()
    this.live = undefined
  }

  private lineSegments(tokens: readonly ThemedToken[]): GhostSegment[] {
    return tokens.map((token) => ({ text: token.content, style: this.style(token) }))
  }

  private allLines(): GhostSegment[][] {
    return Array.from({ length: this.live!.lineCount }, (_, line) =>
      this.lineSegments(this.live!.getLineTokens(line).tokens),
    )
  }

  private flatten(): GhostSegment[] {
    const out: GhostSegment[] = []

    this.lines.forEach((line, index) => {
      out.push(...line)

      if (index < this.lines.length - 1) out.push({ text: "\n", style: "" })
    })

    return out
  }
}
