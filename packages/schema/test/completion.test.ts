import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { Completion } from "../src/completion.js"

describe("Completion contracts", () => {
  const request = { path: "src/a.ts", language: "typescript", prefix: "const a = ", suffix: "\n" }

  test("omits an undefined model when encoding", () => {
    expect(Schema.encodeSync(Completion.Request)({ ...request, model: undefined })).toEqual(request)
  })

  test("accepts a model reference", () => {
    const model = { providerID: "opencode", id: "big-pickle" }
    const decoded = Schema.decodeUnknownSync(Completion.Request)({ ...request, model })
    expect(decoded).toMatchObject(request)
    expect(String(decoded.model?.id)).toBe(model.id)
    expect(String(decoded.model?.providerID)).toBe(model.providerID)
  })

  test("rejects fields over their request caps", () => {
    const decode = Schema.decodeUnknownSync(Completion.Request)
    for (const [field, limit] of [
      ["path", 1024],
      ["language", 64],
      ["prefix", 1500],
      ["suffix", 500],
    ] as const) {
      expect(() => decode({ ...request, [field]: "x".repeat(limit + 1) })).toThrow()
      expect(decode({ ...request, [field]: "x".repeat(limit) })).toBeTruthy()
    }
  })

  test("keeps stable identifiers", () => {
    expect(Completion.ID.ast.annotations?.identifier).toBe("Completion.ID")
    expect(Completion.Request.ast.annotations?.identifier).toBe("Completion.Request")
    expect(Completion.Response.ast.annotations?.identifier).toBe("Completion.Response")
    expect(Completion.HistoryEntry.ast.annotations?.identifier).toBe("Completion.HistoryEntry")
  })

  test("creates history entry IDs with the completion prefix", () => {
    expect(Completion.ID.create()).toStartWith("cmp_")
  })

  test("omits undefined optional history fields when encoding", () => {
    const entry = {
      id: Completion.ID.create(),
      created: 1_700_000_000_000,
      path: "src/a.ts",
      language: "typescript",
      prompt: "prompt",
      text: "const a = 1",
      error: undefined,
    }
    expect(Schema.encodeSync(Completion.HistoryEntry)(entry)).toEqual({
      id: entry.id,
      created: entry.created,
      path: entry.path,
      language: entry.language,
      prompt: entry.prompt,
      text: entry.text,
    })
    expect(
      Schema.encodeSync(Completion.HistoryEntry)({
        id: entry.id,
        created: entry.created,
        path: entry.path,
        language: entry.language,
        model: undefined,
        prompt: entry.prompt,
        error: "Cancelled",
      }),
    ).toEqual({
      id: entry.id,
      created: entry.created,
      path: entry.path,
      language: entry.language,
      prompt: entry.prompt,
      error: "Cancelled",
    })
  })
})
