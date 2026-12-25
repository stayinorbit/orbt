import { describe, expect, test } from "bun:test"
import { CodeCompletion } from "@opencode/core/code-completion"

describe("CodeCompletion.prompt", () => {
  test("marks the caret and asks for insertable text only", () => {
    const prompt = CodeCompletion.prompt({
      path: "src/a.ts",
      language: "typescript",
      prefix: "const a = 1\n",
      suffix: "",
    })

    expect(prompt).toContain("<CURSOR>")
    expect(prompt).toContain("File: src/a.ts")
    expect(prompt).toContain("Language: typescript")
    expect(prompt).toContain("no explanation, no markdown and no code fences")
    expect(prompt).toContain("Do not repeat code that appears before the caret")
  })
})

describe("CodeCompletion.sanitize", () => {
  test("keeps plain code", () => {
    expect(CodeCompletion.sanitize("  const x = 1")).toBe("  const x = 1")
  })

  test("strips a surrounding code fence", () => {
    expect(CodeCompletion.sanitize("```ts\nconst x = 1\n```")).toBe("const x = 1")
  })

  test("extracts a fenced block from prose", () => {
    expect(CodeCompletion.sanitize("Here is the completion:\n```ts\nconst x = 1\n```\nHope that helps.")).toBe(
      "const x = 1",
    )
  })

  test("strips an unclosed code fence", () => {
    expect(CodeCompletion.sanitize("```ts\nconst x = 1")).toBe("const x = 1")
  })

  test("normalizes line endings and trims trailing whitespace", () => {
    expect(CodeCompletion.sanitize("const a = 1  \r\nconst b = 2\r\n")).toBe("const a = 1\nconst b = 2")
  })

  test("drops whitespace-only replies", () => {
    expect(CodeCompletion.sanitize("   \n\t")).toBe("")
  })

  test("takes what follows an echoed caret marker", () => {
    expect(CodeCompletion.sanitize("const a <CURSOR> = 1")).toBe(" = 1")
  })

  test("drops a reply that is too long", () => {
    expect(CodeCompletion.sanitize("x".repeat(CodeCompletion.MAX_CHARS + 1))).toBe("")
  })

  test("drops a reply with too many lines", () => {
    expect(CodeCompletion.sanitize("a\nb\nc\nd\ne\nf")).toBe("")
  })
})
