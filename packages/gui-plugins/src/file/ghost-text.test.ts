import { describe, expect, test } from "bun:test"
import {
  GHOST_MAX_CHARS,
  GHOST_PREFIX_CHARS,
  GHOST_SUFFIX_CHARS,
  ghostModel,
  ghostPrompt,
  ghostRequest,
  reuseSegments,
  sanitizeGhost,
  withGhost,
} from "./ghost-text"

describe("ghostRequest", () => {
  test("carries a capped window around the caret", () => {
    const text = "a".repeat(GHOST_PREFIX_CHARS + 10) + "CURSOR" + "b".repeat(GHOST_SUFFIX_CHARS + 10)
    const offset = GHOST_PREFIX_CHARS + 10
    const result = ghostRequest(text, offset, "src/a.ts", "typescript")

    expect(result.path).toBe("src/a.ts")
    expect(result.language).toBe("typescript")
    expect(result.prefix).toHaveLength(GHOST_PREFIX_CHARS)
    expect(result.suffix).toHaveLength(GHOST_SUFFIX_CHARS)
    expect(result.prefix.endsWith("a")).toBe(true)
    expect(result.suffix.startsWith("CURSOR")).toBe(true)
  })
})

describe("ghostPrompt", () => {
  test("marks the caret and asks for insertable text only", () => {
    const prompt = ghostPrompt(ghostRequest("const a = 1\n", 12, "src/a.ts", "typescript"))

    expect(prompt).toContain("<CURSOR>")
    expect(prompt).toContain("File: src/a.ts")
    expect(prompt).toContain("Language: typescript")
    expect(prompt).toContain("no explanation, no markdown and no code fences")
    expect(prompt).toContain("Do not repeat code that appears before the caret")
  })
})

describe("ghostModel", () => {
  const chat = { providerID: "anthropic", modelID: "claude-sonnet", variant: "high" }

  test("uses the chosen completion model without the chat variant", () => {
    expect(ghostModel({ providerID: "opencode", id: "big-pickle" }, chat)).toEqual({
      providerID: "opencode",
      id: "big-pickle",
    })
  })

  test("falls back to the chat model", () => {
    expect(ghostModel(undefined, chat)).toEqual({ providerID: "anthropic", id: "claude-sonnet" })
  })

  test("omits the model when neither is set", () => {
    expect(ghostModel(undefined, undefined)).toBeUndefined()
  })
})

describe("sanitizeGhost", () => {
  test("keeps plain code", () => {
    expect(sanitizeGhost("  const x = 1")).toBe("  const x = 1")
  })

  test("strips a surrounding code fence", () => {
    expect(sanitizeGhost("```ts\nconst x = 1\n```")).toBe("const x = 1")
  })

  test("extracts a fenced block from prose", () => {
    expect(sanitizeGhost("Here is the completion:\n```ts\nconst x = 1\n```\nHope that helps.")).toBe("const x = 1")
  })

  test("strips an unclosed code fence", () => {
    expect(sanitizeGhost("```ts\nconst x = 1")).toBe("const x = 1")
  })

  test("normalizes line endings and trims trailing whitespace", () => {
    expect(sanitizeGhost("const a = 1  \r\nconst b = 2\r\n")).toBe("const a = 1\nconst b = 2")
  })

  test("drops whitespace-only replies", () => {
    expect(sanitizeGhost("   \n\t")).toBe("")
  })

  test("takes what follows an echoed caret marker", () => {
    expect(sanitizeGhost("const a <CURSOR> = 1")).toBe(" = 1")
  })

  test("drops a reply that is too long", () => {
    expect(sanitizeGhost("x".repeat(GHOST_MAX_CHARS + 1))).toBe("")
  })

  test("drops a reply with too many lines", () => {
    expect(sanitizeGhost("a\nb\nc\nd\ne\nf")).toBe("")
  })
})

describe("withGhost", () => {
  const tokens = [
    { text: "const ", style: "keyword" },
    { text: "a = 1", style: "" },
    { text: "\n", style: "" },
  ]

  test("no suggestion keeps the tokens as they are", () => {
    expect(withGhost(tokens, 6, "")).toEqual(tokens)
  })

  test("splits the token under the caret", () => {
    expect(withGhost(tokens, 6, "x")).toEqual([
      { text: "const ", style: "keyword" },
      { text: "x", style: "keyword", ghost: true },
      { text: "a = 1", style: "" },
      { text: "\n", style: "" },
    ])
  })

  test("inserts inside a token", () => {
    expect(withGhost(tokens, 8, "x")).toEqual([
      { text: "const ", style: "keyword" },
      { text: "a ", style: "" },
      { text: "x", style: "", ghost: true },
      { text: "= 1", style: "" },
      { text: "\n", style: "" },
    ])
  })

  test("appends when the offset is past the tokens", () => {
    expect(withGhost(tokens, 999, "x")).toEqual([...tokens, { text: "x", ghost: true }])
  })
})

describe("reuseSegments", () => {
  const line = (text: string, style = "") => ({ text, style })

  test("keeps the spans before and after an edit", () => {
    const before = [line("const "), line("a"), line(" = 1"), line("\n")]
    const after = [line("const "), line("ab"), line(" = 1"), line("\n")]
    const reused = reuseSegments(before, after)

    expect(reused[0]).toBe(before[0])
    expect(reused[1]).toBe(after[1])
    expect(reused[2]).toBe(before[2])
    expect(reused[3]).toBe(before[3])
  })

  test("keeps the tail when an edit adds a span", () => {
    const before = [line("a"), line("b"), line("c")]
    const after = [line("a"), line("x"), line("b"), line("c")]
    const reused = reuseSegments(before, after)

    expect(reused.map((segment) => segment.text)).toEqual(["a", "x", "b", "c"])
    expect(reused[2]).toBe(before[1])
    expect(reused[3]).toBe(before[2])
  })

  test("keeps the head when an edit removes a span", () => {
    const before = [line("a"), line("x"), line("b"), line("c")]
    const after = [line("a"), line("b"), line("c")]
    const reused = reuseSegments(before, after)

    expect(reused[0]).toBe(before[0])
    expect(reused[1]).toBe(before[2])
    expect(reused[2]).toBe(before[3])
  })

  test("does not reuse a span whose suggestion flag changed", () => {
    const before = [{ text: "a" }, { text: "b" }]
    const after = [{ text: "a" }, { text: "b", ghost: true }]

    expect(reuseSegments(before, after)[1]).not.toBe(before[1])
  })

  test("rebuilds everything when the whole text changed", () => {
    const before = [line("a"), line("b")]
    const after = [line("y"), line("z")]

    expect(reuseSegments(before, after)).toEqual(after)
  })
})
