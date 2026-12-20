import { describe, expect, test } from "bun:test"
import {
  duplicateLines,
  indentGuideColumns,
  indentLines,
  matchingBracket,
  moveLines,
  nextOccurrence,
  selectedLineRange,
  smartHome,
  toggleLineComments,
} from "./editor-commands"

describe("selectedLineRange", () => {
  test("includes whole touched lines and excludes a trailing line start", () => {
    const text = "one\ntwo\nthree"

    expect(selectedLineRange(text, 1, 1)).toEqual({ start: 0, end: 3 })
    expect(selectedLineRange(text, 0, 4)).toEqual({ start: 0, end: 3 })
    expect(selectedLineRange(text, 4, 8)).toEqual({ start: 4, end: 7 })
  })
})

describe("indentLines", () => {
  test("indents and outdents every selected line", () => {
    const text = "a\nb\nc"
    const indented = indentLines(text, 0, text.length, false)

    expect(indented.text).toBe("  a\n  b\n  c")
    expect(indented.selectionStart).toBe(0)
    expect(indented.selectionEnd).toBe(indented.text.length)
    expect(indentLines(indented.text, 0, indented.text.length, true).text).toBe(text)
  })

  test("outdent removes a tab or up to two spaces", () => {
    expect(indentLines("\ta", 0, 2, true).text).toBe("a")
    expect(indentLines("    a", 0, 5, true).text).toBe("  a")
  })
})

describe("toggleLineComments", () => {
  test("comments and uncomments with the language token", () => {
    const text = "  a\n  b"
    const commented = toggleLineComments(text, 0, text.length, "typescript")

    expect(commented.text).toBe("  // a\n  // b")
    expect(toggleLineComments(commented.text, 0, commented.text.length, "typescript").text).toBe(text)
    expect(toggleLineComments("SELECT 1", 0, 8, "sql").text).toBe("-- SELECT 1")
  })
})

describe("moveLines", () => {
  test("moves a selected block up and down with the selection following it", () => {
    const text = "a\nb\nc"
    const down = moveLines(text, 2, 2, 1)

    expect(down).toMatchObject({
      start: 2,
      end: 5,
      text: "c\nb",
      selectionStart: 4,
      selectionEnd: 5,
    })
    const up = moveLines(text, 4, 4, -1)

    expect(up).toMatchObject({
      start: 2,
      end: 5,
      text: "c\nb",
      selectionStart: 2,
      selectionEnd: 3,
    })
    expect(moveLines(text, 0, 0, -1)).toBeUndefined()
    expect(moveLines(text, 4, 4, 1)).toBeUndefined()
  })
})

describe("duplicateLines", () => {
  test("inserts the block below itself and selects the copy", () => {
    const result = duplicateLines("a\nb", 0, 1)

    expect(result).toMatchObject({
      start: 1,
      end: 1,
      text: "\na",
      selectionStart: 2,
      selectionEnd: 3,
    })
  })
})

describe("nextOccurrence", () => {
  test("finds the word under the caret and wraps to the start", () => {
    const text = "foo bar foo"
    const first = nextOccurrence(text, 1, 1)
    const second = nextOccurrence(text, 8, 11)
    const wrapped = nextOccurrence(text, 9, 9)

    expect(first).toEqual({ start: 8, end: 11 })
    expect(second).toEqual({ start: 0, end: 3 })
    expect(wrapped).toEqual({ start: 0, end: 3 })
  })
})

describe("smartHome", () => {
  test("toggles between the first non-whitespace character and the line start", () => {
    const text = "  hello"

    expect(smartHome(text, 4)).toBe(2)
    expect(smartHome(text, 2)).toBe(0)
    expect(smartHome(text, 0)).toBe(2)
  })
})

describe("indentGuideColumns", () => {
  test("counts spaces and tabs in visual columns", () => {
    expect(indentGuideColumns("    code")).toEqual([2, 4])
    expect(indentGuideColumns("\t\tcode")).toEqual([2, 4])
    expect(indentGuideColumns(" \tcode")).toEqual([2])
    expect(indentGuideColumns("code")).toEqual([])
  })
})

describe("matchingBracket", () => {
  test("finds nested pairs from before and after the caret", () => {
    const text = "f(a, (b))"

    expect(matchingBracket(text, 1)).toEqual({ open: 1, close: 8 })
    expect(matchingBracket(text, 2)).toEqual({ open: 1, close: 8 })
    expect(matchingBracket(text, 5)).toEqual({ open: 5, close: 7 })
    expect(matchingBracket(text, 7)).toEqual({ open: 5, close: 7 })
    expect(matchingBracket("f(a]", 1)).toBeUndefined()
    expect(matchingBracket("plain", 2)).toBeUndefined()
  })
})
