import { describe, expect, test } from "bun:test"
import { editBaseline, editorText } from "./editor-draft"

describe("editorText", () => {
  test("shows disk content when there is no draft", () => {
    expect(editorText(undefined, "from agent")).toBe("from agent")
  })

  test("a clean draft follows the file the agent just changed", () => {
    expect(editorText({ text: "old", saved: "old" }, "from agent")).toBe("from agent")
  })

  test("unsaved user edits are preserved", () => {
    expect(editorText({ text: "my edits", saved: "old" }, "from agent")).toBe("my edits")
  })
})

describe("editBaseline", () => {
  test("a clean draft uses fresh disk content as its baseline", () => {
    expect(editBaseline({ text: "old", saved: "old" }, "from agent")).toBe("from agent")
  })

  test("a dirty draft keeps its original baseline", () => {
    expect(editBaseline({ text: "my edits", saved: "old" }, "from agent")).toBe("old")
  })
})
