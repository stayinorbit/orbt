import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { registry } from "~/skills/registry"

// The skill registry /skills.json serves. It is a committed file, and every listing points at a skill
// directory committed beside it: a source that is missing its index or its files would install nothing.
const file = fileURLToPath(new URL("../data/skills.json", import.meta.url))
const root = fileURLToPath(new URL("../public", import.meta.url))

async function committed() {
  const parsed = registry.safeParse(JSON.parse(await readFile(file, "utf8")))
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues, null, 2))

  return parsed.data
}

describe("skill registry", () => {
  test("the committed listings match the schema", async () => {
    expect((await committed()).skills.length).toBeGreaterThan(0)
  })

  test("ids are unique, so a card and a skill are unambiguous", async () => {
    const skills = (await committed()).skills
    expect(new Set(skills.map((skill) => skill.id)).size).toBe(skills.length)
  })

  test("every source holds the index and files a server pulls", async () => {
    for (const skill of (await committed()).skills) {
      const directory = path.join(root, skill.source)
      const index = Bun.file(path.join(directory, "index.json"))
      expect(await index.exists()).toBe(true)

      const parsed = JSON.parse(await index.text()) as { skills: { name: string; files: string[] }[] }
      expect(parsed.skills.map((entry) => entry.name)).toContain(skill.id)

      for (const entry of parsed.skills) {
        for (const file of entry.files) expect(await Bun.file(path.join(directory, entry.name, file)).exists()).toBe(true)
      }
    }
  })
})
