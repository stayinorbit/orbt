import { describe, expect, test } from "bun:test"
import { fileOperation } from "./file-operation"

describe("fileOperation", () => {
  test("a new file from the write tool is a create", () => {
    expect(fileOperation("write", { path: "src/a.ts" }, "Created file successfully: src/a.ts")).toEqual({
      file: "src/a.ts",
      kind: "create",
    })
  })

  test("an overwrite from the write tool is a write", () => {
    expect(fileOperation("write", { path: "src/a.ts" }, "Wrote file successfully: src/a.ts")).toEqual({
      file: "src/a.ts",
      kind: "write",
    })
  })

  test("edit and patch tools are edits", () => {
    for (const tool of ["edit", "patch"]) {
      expect(fileOperation(tool, { path: "src/a.ts" }, "ok")).toEqual({ file: "src/a.ts", kind: "edit" })
    }
  })

  test("a delete tool is a delete", () => {
    expect(fileOperation("delete", { path: "src/a.ts" }, "ok")).toEqual({ file: "src/a.ts", kind: "delete" })
  })

  test("tools without a file path or unrelated tools produce nothing", () => {
    expect(fileOperation("write", {}, "ok")).toBeUndefined()
    expect(fileOperation("shell", { path: "src/a.ts" }, "ok")).toBeUndefined()
  })
})
