import { describe, expect, test } from "bun:test"
import { buildLayout, displayToReal, editFromDisplay, foldableBlocks, hiddenLines, shiftFolds } from "./editor-fold"

describe("foldableBlocks", () => {
  test("a `} else {` line closes the previous block and opens the next one", () => {
    const text = ["function x() {", "  if (a) {", "    return 1", "  } else {", "    return 2", "  }", "}"].join("\n")

    expect(foldableBlocks(text)).toEqual([
      { startLine: 1, endLine: 3 },
      { startLine: 3, endLine: 5 },
      { startLine: 0, endLine: 6 },
    ])
  })

  test("an inline element with a closing tag is not an opener", () => {
    expect(foldableBlocks(["<b>x</b>", "plain"].join("\n"))).toEqual([])
  })

  test("a JSX open tag folds to its closing tag and self-closing tags are ignored", () => {
    expect(foldableBlocks(["<div>", "  <b />", "</div>"].join("\n"))).toEqual([{ startLine: 0, endLine: 2 }])
  })

  test("adjacent open and close lines are ignored", () => {
    expect(foldableBlocks(["{", "}"].join("\n"))).toEqual([])
  })

  test("brackets in strings and comments are ignored", () => {
    const text = [
      "function x() {",
      '  const a = "{"',
      "  // }",
      "  /* } */",
      "  return a",
      "}",
    ].join("\n")

    expect(foldableBlocks(text)).toEqual([{ startLine: 0, endLine: 5 }])
  })

  test("a mismatched closer does not fold partial code", () => {
    const text = ["{", "  [", ")", "]"].join("\n")

    expect(foldableBlocks(text)).toEqual([{ startLine: 1, endLine: 3 }])
  })
})

describe("hiddenLines", () => {
  test("hides the interior but keeps the opener and closer", () => {
    expect([...hiddenLines({ 0: true }, [{ startLine: 0, endLine: 3 }])]).toEqual([1, 2])
  })
})

describe("buildLayout", () => {
  const layout = buildLayout("a\nb\nc\nd\ne", new Set([2]))

  test("reuses unchanged lines so the gutter keeps row identity", () => {
    const before = buildLayout("a\nb\nc", new Set())
    const after = buildLayout("a\nb\nc!", new Set(), before)

    expect(after.lines[0]).toBe(before.lines[0])
    expect(after.lines[1]).toBe(before.lines[1])
    expect(after.lines[2]).not.toBe(before.lines[2])
  })

  test("uses real line numbers and maps folded offsets to real offsets", () => {
    expect(layout.text).toBe("a\nb\nd\ne")
    expect(layout.lines.map((line) => line.number)).toEqual([1, 2, 4, 5])
    expect(displayToReal(layout, 0)).toBe(0)
    expect(displayToReal(layout, 2)).toBe(2)
    expect(displayToReal(layout, 3)).toBe(3)
    expect(displayToReal(layout, 4)).toBe(6)
    expect(displayToReal(layout, 6)).toBe(8)
  })
})

describe("shiftFolds", () => {
  test("keeps the same object when no line count changed", () => {
    const folds = { 1: true }

    expect(shiftFolds(folds, 0, 0, 0)).toBe(folds)
  })

  test("moves folds when lines are inserted above them", () => {
    expect(shiftFolds({ 4: true }, 1, 0, 2)).toEqual({ 6: true })
  })

  test("moves folds when lines are deleted above them", () => {
    expect(shiftFolds({ 4: true }, 1, 2, 0)).toEqual({ 2: true })
  })

  test("drops a fold whose opener was deleted", () => {
    expect(shiftFolds({ 1: true, 5: true }, 1, 2, 0)).toEqual({ 3: true })
  })
})

describe("editFromDisplay", () => {
  const real = "a\nb\nc\nd\ne"
  const folds = { 1: true }
  const layout = buildLayout(real, hiddenLines(folds, [{ startLine: 1, endLine: 3 }]))

  test("inserting a line above a fold edits the real text and keeps the fold", () => {
    const result = editFromDisplay({ real, display: layout.text, nextDisplay: "a\nb\nx\nd\ne", layout, folds })

    expect(result.text).toBe("a\nb\nc\nx\nd\ne")
    expect(result.caret).toBe(8)
    expect(result.displayCaret).toBe(6)
    expect(result.folds).toEqual({ 1: true })
  })

  test("deleting a visible fold opener drops the fold and keeps the caret aligned", () => {
    const result = editFromDisplay({ real, display: layout.text, nextDisplay: "a\nd\ne", layout, folds })

    expect(result.text).toBe("a\nd\ne")
    expect(result.caret).toBe(2)
    expect(result.displayCaret).toBe(2)
    expect(result.folds).toEqual({})
  })
})
