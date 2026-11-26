import { describe, expect, test } from "bun:test"
import { compareFiles, diffLines } from "../src/diff"

describe("compareFiles", () => {
  test("classifies added, removed and changed paths", () => {
    const changes = compareFiles(
      [
        { path: "README.md", blobHash: "a" },
        { path: "src/old.ts", blobHash: "b" },
        { path: "src/same.ts", blobHash: "c" },
      ],
      [
        { path: "README.md", blobHash: "d" },
        { path: "src/new.ts", blobHash: "e" },
        { path: "src/same.ts", blobHash: "c" },
      ],
    )
    expect(changes).toEqual([
      { path: "README.md", status: "changed" },
      { path: "src/new.ts", status: "added" },
      { path: "src/old.ts", status: "removed" },
      { path: "src/same.ts", status: "same" },
    ])
  })
})

describe("diffLines", () => {
  test("says nothing for identical files", () => {
    expect(diffLines("a\nb\n", "a\nb\n")).toEqual({ lines: [], truncated: false })
  })

  test("marks the changed line with context", () => {
    const diff = diffLines("one\ntwo\nthree\n", "one\nTWO\nthree\n")
    expect(diff.lines.map((line) => `${line.kind}:${line.text}`)).toEqual([
      "same:one",
      "remove:two",
      "add:TWO",
      "same:three",
    ])
  })

  test("keeps an added trailing line", () => {
    const diff = diffLines("a\n", "a\nb\n")
    expect(diff.lines.some((line) => line.kind === "add" && line.text === "b")).toBe(true)
  })
})
