import { expect, test } from "bun:test"
import { clearFiles, removeChange, setActivity, upsertChange, type ChangeStore } from "./agent-changes"

type Files = {
  files: Array<{ path: string; before: string; after: string; added: number; removed: number; created?: boolean }>
  activity?: { path: string; kind: "open" | "create" | "change" | "delete" }
}

function store(): ChangeStore {
  let value: Files = { files: [] }

  return {
    get value() {
      return value
    },
    update(mutate) {
      const draft = { ...value, files: value.files.map((file) => ({ ...file })) }

      mutate(draft)
      value = draft
    },
  }
}

const change = { path: "a.ts", before: "old", after: "new", added: 1, removed: 1 }

test("upsert adds then updates the same file without duplicating it", () => {
  const target = store()

  upsertChange(target, change)
  upsertChange(target, { ...change, after: "newer" })

  expect(target.value?.files).toHaveLength(1)
  expect(target.value?.files[0].after).toBe("newer")
})

test("upsert keeps the original before and recomputes added/removed", () => {
  const target = store()

  upsertChange(target, change)
  upsertChange(target, { ...change, after: "newer", added: 9, removed: 9 })

  const file = target.value?.files[0]
  expect(file?.before).toBe("old")
  expect(file?.added).toBe(1)
  expect(file?.removed).toBe(1)
})

test("a net-zero change is removed from the list", () => {
  const target = store()

  upsertChange(target, change)
  upsertChange(target, { ...change, after: "old" })

  expect(target.value?.files).toEqual([])
})

test("remove with a stale expectedAfter keeps the entry; the current one removes it", () => {
  const target = store()

  upsertChange(target, change)
  removeChange(target, "a.ts", "someone-elses-after")
  expect(target.value?.files).toHaveLength(1)

  removeChange(target, "a.ts", "new")
  expect(target.value?.files).toEqual([])
})

test("clearFiles clears files but leaves activity", () => {
  const target = store()

  upsertChange(target, change)
  setActivity(target, { path: "a.ts", kind: "change" })
  clearFiles(target)

  expect(target.value?.files).toEqual([])
  expect(target.value?.activity).toEqual({ path: "a.ts", kind: "change" })
})

test("activity marks what the agent is doing now; clearFiles leaves it until setActivity", () => {
  const target = store()

  setActivity(target, { path: "a.ts", kind: "change" })
  expect(target.value?.activity).toEqual({ path: "a.ts", kind: "change" })

  setActivity(target, { path: "a.ts", kind: "delete" })
  clearFiles(target)

  expect(target.value?.files).toEqual([])
  expect(target.value?.activity).toEqual({ path: "a.ts", kind: "delete" })

  setActivity(target, undefined)
  expect(target.value?.activity).toBeUndefined()
})

test("clearFiles clears the list", () => {
  const target = store()

  upsertChange(target, change)
  clearFiles(target)

  expect(target.value?.files).toEqual([])
})
