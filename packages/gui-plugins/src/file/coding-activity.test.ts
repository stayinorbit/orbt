import { describe, expect, test } from "bun:test"
import { codingActivityFromEvent, isCodingOperationSuccess } from "./coding-activity"

const event = (sessionID: string, file: string, kind: string) => ({
  type: "filesystem.operation",
  data: { sessionID, file, kind },
})

describe("codingActivityFromEvent", () => {
  test("maps agent file operations for the active session", () => {
    expect(codingActivityFromEvent(event("session-1", "src/a.ts", "create"), "session-1")).toEqual({
      path: "src/a.ts",
      kind: "create",
    })
    expect(codingActivityFromEvent(event("session-1", "src/a.ts", "write"), "session-1")).toEqual({
      path: "src/a.ts",
      kind: "change",
    })
    expect(codingActivityFromEvent(event("session-1", "src/a.ts", "edit"), "session-1")).toEqual({
      path: "src/a.ts",
      kind: "change",
    })
    expect(codingActivityFromEvent(event("session-1", "src/a.ts", "delete"), "session-1")).toEqual({
      path: "src/a.ts",
      kind: "delete",
    })
  })

  test("ignores events from another session or another type", () => {
    expect(codingActivityFromEvent(event("session-2", "src/a.ts", "write"), "session-1")).toBeUndefined()
    expect(codingActivityFromEvent({ type: "filesystem.changed", data: { sessionID: "session-1", file: "a", kind: "change" } }, "session-1")).toBeUndefined()
  })

  test("green for writes, red for deletes", () => {
    expect(isCodingOperationSuccess("create")).toBe(true)
    expect(isCodingOperationSuccess("change")).toBe(true)
    expect(isCodingOperationSuccess("delete")).toBe(false)
  })
})
