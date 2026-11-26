import { expect, test } from "bun:test"
import { EditorHighlighter } from "./editor-highlight"

const style = (token: { color?: string }) => token.color ?? ""

test("keeps colors and exact text across successive edits", () => {
  const highlighter = new EditorHighlighter(style)

  const texts = [
    "const a = 1\nconst b = 2",
    "const a = 1\nconst b = 3",
    "const a = 1\nconst c = 4\nconst b = 3",
    "const a = 1\nconst b = 3",
    "/* a block comment\n   continues here */\nconst a = 1",
    "/* a block comment\n   continues here */\nconst a = 2",
  ]

  try {
    for (const text of texts) {
      const segments = highlighter.update(text, "javascript")

      expect(segments.map((segment) => segment.text).join("")).toBe(text)
      expect(segments.some((segment) => Boolean(segment.style))).toBe(true)
    }
  } finally {
    highlighter.dispose()
  }
})

test("switching language retokenizes from scratch", () => {
  const highlighter = new EditorHighlighter(style)

  try {
    for (const lang of ["javascript", "python", "json"] as const) {
      const text = '{"a": 1}'

      expect(
        highlighter
          .update(text, lang)
          .map((segment) => segment.text)
          .join(""),
      ).toBe(text)
    }
  } finally {
    highlighter.dispose()
  }
})
