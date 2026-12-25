import { describe, expect } from "bun:test"
import { Completion } from "@opencode/schema/completion"
import { Effect } from "effect"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { CompletionHistory } from "@opencode/core/completion-history"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(CompletionHistory.node))

function entry(index: number, overrides: Partial<Completion.HistoryEntry> = {}): Completion.HistoryEntry {
  return {
    id: Completion.ID.create(),
    created: 1_700_000_000_000 + index,
    path: "src/a.ts",
    language: "typescript",
    prompt: `prompt ${index}`,
    text: `text ${index}`,
    ...overrides,
  }
}

describe("CompletionHistory", () => {
  it.effect("returns an empty history before any request is recorded", () =>
    Effect.gen(function* () {
      const history = yield* CompletionHistory.Service
      expect(yield* history.list()).toEqual([])
    }),
  )

  it.effect("records newest first and omits absent optional fields", () =>
    Effect.gen(function* () {
      const history = yield* CompletionHistory.Service
      const failed = entry(1, { text: undefined, error: "authentication: missing key" })
      const succeeded = entry(2, { error: undefined })
      yield* history.record(failed)
      yield* history.record(succeeded)

      const listed = yield* history.list()
      expect(listed).toEqual([succeeded, failed])
      expect("error" in listed[0]!).toBe(false)
      expect("text" in listed[1]!).toBe(false)
    }),
  )

  it.effect("keeps only the newest 50 requests", () =>
    Effect.gen(function* () {
      const history = yield* CompletionHistory.Service
      const entries = Array.from({ length: CompletionHistory.LIMIT + 5 }, (_, index) => entry(index))
      for (const item of entries) yield* history.record(item)

      const listed = yield* history.list()
      expect(listed).toHaveLength(CompletionHistory.LIMIT)
      expect(String(listed[0]?.id)).toBe(String(entries.at(-1)?.id))
      expect(String(listed.at(-1)?.id)).toBe(String(entries[5]?.id))
    }),
  )

  it.effect("serializes concurrent records without losing entries", () =>
    Effect.gen(function* () {
      const history = yield* CompletionHistory.Service
      const entries = Array.from({ length: 25 }, (_, index) => entry(index))
      yield* Effect.all(
        entries.map((item) => history.record(item)),
        { concurrency: "unbounded", discard: true },
      )

      const listed = yield* history.list()
      expect(listed).toHaveLength(entries.length)
      expect(new Set(listed.map((item) => item.id)).size).toBe(entries.length)
    }),
  )

  it.effect("clears history and accepts new records afterwards", () =>
    Effect.gen(function* () {
      const history = yield* CompletionHistory.Service
      yield* history.record(entry(1))
      yield* history.clear()
      expect(yield* history.list()).toEqual([])

      const next = entry(2)
      yield* history.record(next)
      expect(yield* history.list()).toEqual([next])
    }),
  )
})
