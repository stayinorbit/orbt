import { describe, expect, test } from "bun:test"
import { createEditorDocument, updateEditorDocument } from "./editor-lines"

describe("updateEditorDocument", () => {
  test("keeps unchanged line objects when a single line is edited", () => {
    const before = createEditorDocument("one\ntwo\nthree")
    const after = updateEditorDocument(before, "one\ntwo!\nthree")

    expect(after.lines[0]).toBe(before.lines[0])
    expect(after.lines[1]).not.toBe(before.lines[1])
    expect(after.lines[2]).toBe(before.lines[2])
    expect(after.lines[1]?.text).toBe("two!")
  })

  test("splices inserted and deleted lines while keeping surrounding identity", () => {
    const before = createEditorDocument("a\nb\nc")
    const inserted = updateEditorDocument(before, "a\nx\ny\nb\nc")

    expect(inserted.lines.map((line) => line.text)).toEqual(["a", "x", "y", "b", "c"])
    expect(inserted.lines[0]).toBe(before.lines[0])
    expect(inserted.lines[3]).toBe(before.lines[1])

    const deleted = updateEditorDocument(inserted, "a\nc")

    expect(deleted.lines.map((line) => line.text)).toEqual(["a", "c"])
    expect(deleted.lines[0]).toBe(before.lines[0])
    expect(deleted.lines[1]).toBe(before.lines[2])
  })

  test("returns the same document when the text is unchanged", () => {
    const before = createEditorDocument("a\nb")

    expect(updateEditorDocument(before, "a\nb")).toBe(before)
  })
})
