import { describe, expect, test } from "bun:test"
import type { FileRow } from "../src/db"
import { countConflicts, mergeBaseID, mergedFiles, planMerge } from "../src/merge"

const file = (path: string, blobHash: string): FileRow => ({
  id: `${path}:${blobHash}`,
  path,
  blobHash,
  size: blobHash.length,
  mime: "text/plain",
})

describe("planMerge", () => {
  test("takes a file only the incoming branch changed", () => {
    const plan = planMerge([file("README.md", "a")], [file("README.md", "a")], [file("README.md", "b")])
    expect(plan).toEqual([{ path: "README.md", action: "take", source: file("README.md", "b"), target: file("README.md", "a") }])
  })

  test("keeps a file only the target branch changed", () => {
    const plan = planMerge([file("README.md", "a")], [file("README.md", "b")], [file("README.md", "a")])
    expect(plan[0].action).toBe("keep")
    expect(mergedFiles(plan, new Set())[0].blobHash).toBe("b")
  })

  test("removes a file the incoming branch deleted and nobody touched", () => {
    const plan = planMerge([file("old.ts", "a")], [file("old.ts", "a")], [])
    expect(plan[0].action).toBe("remove")
    expect(mergedFiles(plan, new Set())).toEqual([])
  })

  test("keeps a file the target branch deleted and the incoming branch left alone", () => {
    const plan = planMerge([file("old.ts", "a")], [], [file("old.ts", "a")])
    expect(plan[0].action).toBe("keep")
    expect(mergedFiles(plan, new Set())).toEqual([])
  })

  test("marks both sides changing one file as a conflict", () => {
    const plan = planMerge([file("README.md", "a")], [file("README.md", "c")], [file("README.md", "b")])
    expect(plan[0].action).toBe("conflict")
    expect(countConflicts(plan)).toBe(1)
  })

  test("treats identical additions as no conflict", () => {
    const plan = planMerge([], [file("new.ts", "x")], [file("new.ts", "x")])
    expect(plan[0].action).toBe("keep")
  })

  test("treats different additions as a new-file conflict", () => {
    const plan = planMerge([], [file("new.ts", "x")], [file("new.ts", "y")])
    expect(plan[0].action).toBe("conflict")
  })

  test("marks delete on one side and modify on the other as a conflict", () => {
    const deleted = planMerge([file("a.ts", "a")], [], [file("a.ts", "b")])
    expect(deleted[0].action).toBe("conflict")
    const modified = planMerge([file("a.ts", "a")], [file("a.ts", "b")], [])
    expect(modified[0].action).toBe("conflict")
  })
})

describe("mergedFiles", () => {
  test("defaults conflicts to the target side", () => {
    const plan = planMerge([file("a.ts", "a")], [file("a.ts", "target")], [file("a.ts", "source")])
    expect(mergedFiles(plan, new Set())[0].blobHash).toBe("target")
  })

  test("takes the incoming side when the path is chosen", () => {
    const plan = planMerge([file("a.ts", "a")], [file("a.ts", "target")], [file("a.ts", "source")])
    expect(mergedFiles(plan, new Set(["a.ts"]))[0].blobHash).toBe("source")
  })

  test("never drops unrelated untouched files", () => {
    const plan = planMerge(
      [file("keep.ts", "k"), file("gone.ts", "g")],
      [file("keep.ts", "k"), file("gone.ts", "g"), file("target-only.ts", "t")],
      [file("keep.ts", "k"), file("gone.ts", "g"), file("source-only.ts", "s")],
    )
    expect(mergedFiles(plan, new Set()).map((entry) => entry.path).sort()).toEqual([
      "gone.ts",
      "keep.ts",
      "source-only.ts",
      "target-only.ts",
    ])
  })
})

describe("mergeBaseID", () => {
  test("finds the newest shared ancestor", () => {
    expect(mergeBaseID(["v4", "v2", "v1"], ["v5", "v2", "v1"])).toBe("v2")
  })

  test("returns null when branches share nothing", () => {
    expect(mergeBaseID(["a"], ["b"])).toBeNull()
  })
})
