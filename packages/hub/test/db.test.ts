import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  createFile,
  createProject,
  createUser,
  createVersion,
  findProject,
  findUserByHandle,
  getUser,
  hasStarred,
  latestVersion,
  listFiles,
  nextVersionNumber,
  openDatabase,
  toggleStar,
} from "../src/db"

test("stores users, projects, versions, files and stars", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "orbt-hub-"))
  const db = openDatabase(path.join(directory, "hub.db"))

  try {
    const user = createUser(db, { id: randomUUID(), handle: "nik", displayName: "Nik" })
    expect(getUser(db, user.id)?.handle).toBe("nik")
    expect(findUserByHandle(db, "nik")?.id).toBe(user.id)
    expect(findUserByHandle(db, "nobody")).toBeNull()

    const projectID = randomUUID()
    createProject(db, {
      id: projectID,
      ownerID: user.id,
      slug: "demo",
      name: "Demo",
      description: "A demo",
      visibility: "public",
      license: null,
    })
    expect(findProject(db, "nik", "demo")?.name).toBe("Demo")

    const versionID = randomUUID()
    createVersion(db, {
      id: versionID,
      projectID,
      number: nextVersionNumber(db, projectID),
      message: "first",
      fileCount: 1,
      totalBytes: 3,
    })
    expect(nextVersionNumber(db, projectID)).toBe(2)
    expect(latestVersion(db, projectID)?.number).toBe(1)

    createFile(db, {
      id: randomUUID(),
      versionID,
      path: "README.md",
      blobHash: "a".repeat(64),
      size: 3,
      mime: "text/plain",
    })
    expect(listFiles(db, versionID).map((file) => file.path)).toEqual(["README.md"])

    expect(hasStarred(db, user.id, projectID)).toBe(false)
    expect(toggleStar(db, user.id, projectID)).toBe(true)
    expect(hasStarred(db, user.id, projectID)).toBe(true)
    expect(findProject(db, "nik", "demo")?.stars).toBe(1)
    expect(toggleStar(db, user.id, projectID)).toBe(false)
    expect(findProject(db, "nik", "demo")?.stars).toBe(0)
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})
