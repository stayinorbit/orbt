import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createLocalStore } from "../src/storage"

test("stores content once and reads it back", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "orbt-hub-blobs-"))
  const store = createLocalStore(directory)

  try {
    const first = await store.put(new TextEncoder().encode("hello"))
    const second = await store.put(new TextEncoder().encode("hello"))

    expect(second).toBe(first)
    expect(await store.has(first)).toBe(true)
    expect(new TextDecoder().decode(await store.get(first))).toBe("hello")

    await store.remove(first)
    expect(await store.has(first)).toBe(false)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("rejects hashes that are not content hashes", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "orbt-hub-blobs-"))
  const store = createLocalStore(directory)

  try {
    expect(store.get("../../etc/passwd")).rejects.toThrow("Invalid blob hash")
    expect(store.has("not-a-hash")).rejects.toThrow("Invalid blob hash")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
