import { expect, test } from "bun:test"
import { contentDiff, reviewHunk } from "./editor-diff"
import { commonEdges, positionAt } from "./editor-highlight"

test("contentDiff shows a changed block with old and new line numbers", () => {
  const before = ["one", "two", "three", "four"].join("\n")
  const after = ["one", "TWO", "THREE", "four"].join("\n")

  const diff = contentDiff(before, after)

  expect(diff.added).toBe(2)
  expect(diff.removed).toBe(2)
  expect(diff.rows.map((row) => `${row.kind}:${row.oldLine ?? "-"}:${row.newLine ?? "-"}:${row.text}`)).toEqual([
    "context:1:1:one",
    "remove:2:-:two",
    "remove:3:-:three",
    "add:-:2:TWO",
    "add:-:3:THREE",
    "context:4:4:four",
  ])
  expect([...diff.addedLines]).toEqual([2, 3])
  expect([...diff.removedLines]).toEqual([2])
  expect(diff.removedRuns).toEqual([{ line: 2, lines: ["two", "three"] }])
  expect(diff.hunks).toEqual([{ oldStart: 1, oldCount: 2, newStart: 1, newCount: 2 }])
})

test("contentDiff reports deletions as red runs with the removed text", () => {
  const diff = contentDiff(["a", "b", "c", "d", "e"].join("\n"), ["a", "d", "e"].join("\n"))

  expect(diff.added).toBe(0)
  expect(diff.removed).toBe(2)
  expect(diff.removedRuns).toEqual([{ line: 2, lines: ["b", "c"] }])
})

test("contentDiff keeps any number of hunks, not just two", () => {
  const before = Array.from({ length: 9 }, (_, index) => `line ${index + 1}`).join("\n")
  const after = before.replace("line 1", "LINE 1").replace("line 5", "LINE 5").replace("line 9", "LINE 9")
  const diff = contentDiff(before, after)

  expect(diff.added).toBe(3)
  expect(diff.removed).toBe(3)
  expect([...diff.addedLines]).toEqual([1, 5, 9])
  expect(diff.removedRuns.map((run) => run.line)).toEqual([1, 5, 9])
  expect(diff.hunks.map((hunk) => hunk.newStart)).toEqual([0, 4, 8])
})

test("reviewHunk rejects one hunk and leaves the others pending", () => {
  const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i"].join("\n")
  const after = ["A", "b", "c", "d", "E", "f", "g", "h", "I"].join("\n")
  const diff = contentDiff(before, after)

  const result = reviewHunk(before, after, diff.hunks[1], "reject")
  const remaining = contentDiff(result.before, result.after)

  expect(result.before).toBe(before)
  expect(result.after).toBe(["A", "b", "c", "d", "e", "f", "g", "h", "I"].join("\n"))
  expect(remaining.hunks.map((hunk) => hunk.newStart)).toEqual([0, 8])
  expect([...remaining.addedLines]).toEqual([1, 9])
})

test("reviewHunk accepts one hunk without touching the disk text", () => {
  const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i"].join("\n")
  const after = ["A", "b", "c", "d", "E", "f", "g", "h", "I"].join("\n")
  const diff = contentDiff(before, after)

  const result = reviewHunk(before, after, diff.hunks[1], "accept")
  const remaining = contentDiff(result.before, result.after)

  expect(result.after).toBe(after)
  expect(result.before).toBe(["a", "b", "c", "d", "E", "f", "g", "h", "i"].join("\n"))
  expect(remaining.hunks.map((hunk) => hunk.newStart)).toEqual([0, 8])
})

test("reviewHunk resolves a pure deletion either way", () => {
  const before = ["a", "b", "c", "d"].join("\n")
  const after = ["a", "d"].join("\n")
  const hunk = contentDiff(before, after).hunks[0]

  expect(hunk).toEqual({ oldStart: 1, oldCount: 2, newStart: 1, newCount: 0 })
  expect(reviewHunk(before, after, hunk, "reject")).toEqual({ before, after: before })
  expect(reviewHunk(before, after, hunk, "accept")).toEqual({ before: after, after })
})

test("reviewHunk resolves a pure insertion either way", () => {
  const before = ["a", "d"].join("\n")
  const after = ["a", "b", "c", "d"].join("\n")
  const hunk = contentDiff(before, after).hunks[0]

  expect(hunk).toEqual({ oldStart: 1, oldCount: 0, newStart: 1, newCount: 2 })
  expect(reviewHunk(before, after, hunk, "reject")).toEqual({ before, after: before })
  expect(reviewHunk(before, after, hunk, "accept")).toEqual({ before: after, after })
})

test("contentDiff reports a pure insertion as added lines only", () => {
  const diff = contentDiff(["a", "b"].join("\n"), ["a", "new", "b"].join("\n"))

  expect(diff.added).toBe(1)
  expect(diff.removed).toBe(0)
  expect(diff.rows.find((row) => row.kind === "add")?.text).toBe("new")
})

test("contentDiff trims distant context", () => {
  const before = Array.from({ length: 40 }, (_, index) => `line ${index}`).join("\n")
  const after = before.replace("line 20", "LINE 20")

  const diff = contentDiff(before, after)

  expect(diff.rows.length).toBeLessThan(20)
  expect(diff.rows.some((row) => row.text === "…")).toBe(true)
})

test("contentDiff is empty when the text is unchanged", () => {
  expect(contentDiff("a\nb", "a\nb").rows).toEqual([])
})

test("positionAt maps an offset to a line and column", () => {
  expect(positionAt("a\nbb\nccc", 0)).toEqual({ line: 0, character: 0 })
  expect(positionAt("a\nbb\nccc", 2)).toEqual({ line: 1, character: 0 })
  expect(positionAt("a\nbb\nccc", 5)).toEqual({ line: 2, character: 0 })
})

test("commonEdges finds the shared prefix and suffix of an edit", () => {
  expect(commonEdges("hello world", "hello there world")).toEqual({ prefix: 6, suffix: 5 })
})
