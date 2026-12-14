import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { registry, type Registry } from "~/plugins/schema"

// The registry the maintainer page writes and /plugins.json serves. It is a committed file, so a
// hand-edited listing that breaks the schema or repeats an id fails here rather than on the site.
const file = fileURLToPath(new URL("../data/plugins.json", import.meta.url))

async function committed(): Promise<Registry> {
  const parsed = registry.safeParse(JSON.parse(await readFile(file, "utf8")))
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues, null, 2))

  return parsed.data
}

describe("plugin registry", () => {
  test("the committed listings match the schema the maintainer page validates with", async () => {
    // The list is empty until the Marketplace ships; the empty registry is still valid.
    expect(Array.isArray((await committed()).plugins)).toBe(true)
  })

  test("ids and packages are unique, so an install and a card are unambiguous", async () => {
    const plugins = (await committed()).plugins
    expect(new Set(plugins.map((plugin) => plugin.id)).size).toBe(plugins.length)
    expect(new Set(plugins.map((plugin) => plugin.package)).size).toBe(plugins.length)
  })
})
