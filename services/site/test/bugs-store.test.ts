import { describe, expect, test } from "bun:test"
import { createBug, listBugs, removeBug, setBugStatus } from "~/bugs/store"

// Without MONGODB_URL the store keeps reports in data/bugs.json, so this exercises the same
// create, list, close and delete calls the API makes. CI has no MONGODB_URL set.
describe("bug store", () => {
  test("keeps a report, changes its status, and deletes it", async () => {
    const created = await createBug({ title: "Test report", details: "Created by the bug store test." })
    expect(created.source).toBe("file")

    const listed = await listBugs()
    expect(listed.bugs.some((report) => report.id === created.bug.id)).toBe(true)

    expect((await setBugStatus(created.bug.id, "closed")).changed).toBe(true)
    const closed = (await listBugs()).bugs.find((report) => report.id === created.bug.id)
    expect(closed?.status).toBe("closed")

    expect((await removeBug(created.bug.id)).removed).toBe(true)
    expect((await listBugs()).bugs.some((report) => report.id === created.bug.id)).toBe(false)
  })

  test("a missing report reports no change instead of throwing", async () => {
    expect((await setBugStatus("missing", "closed")).changed).toBe(false)
    expect((await removeBug("missing")).removed).toBe(false)
  })
})
