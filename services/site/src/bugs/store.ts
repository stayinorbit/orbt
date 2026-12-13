import { secret } from "~/lib/secret"
import { bug, bugFile, type Bug, type BugInput } from "./schema"

/** Where the reports are kept. The maintainer page shows it. */
export type Source = "mongodb" | "file"

export function bugsAdminToken() {
  return secret("BUGS_ADMIN_TOKEN")
}

type MongoCollection = {
  find(filter: Record<string, never>): {
    sort(sort: Record<string, 1 | -1>): { limit(limit: number): { toArray(): Promise<unknown[]> } }
  }
  insertOne(document: Bug): Promise<unknown>
  updateOne(
    filter: { id: string },
    update: { $set: { status: Bug["status"] } },
  ): Promise<{ matchedCount: number }>
  deleteOne(filter: { id: string }): Promise<{ deletedCount: number }>
}

type MongoClient = {
  connect(): Promise<unknown>
  db(name: string): { collection(name: string): MongoCollection }
}

const LIMIT = 200

let collection: Promise<MongoCollection | undefined> | undefined

/**
 * MongoDB when MONGODB_URL is set. The driver is a Node package with dependencies that the
 * Cloudflare Worker build cannot bundle, so it is loaded through `createRequire` at runtime: neither
 * bundler resolves it. A runtime that cannot load it falls back to the local file, which is a
 * development convenience only.
 */
function mongoCollection() {
  collection ??= open()
  return collection
}

async function open(): Promise<MongoCollection | undefined> {
  const url = secret("MONGODB_URL")
  if (!url) return undefined

  try {
    const { createRequire } = await import("node:module")
    const specifier = "mongodb"
    const driver = createRequire(import.meta.url)(specifier) as { MongoClient: new (url: string) => MongoClient }
    const client = new driver.MongoClient(url)
    await client.connect()
    return client
      .db(secret("MONGODB_DB") ?? "orbt")
      .collection(secret("MONGODB_BUGS_COLLECTION") ?? "bugs")
  } catch (cause) {
    console.error("MongoDB is unavailable; bug reports fall back to the local file.", cause)
    return undefined
  }
}

/** The file the local backend reads and writes. Relative to the site's working directory. */
function localFile() {
  return `${process.cwd()}/data/bugs.json`
}

async function readLocal(): Promise<Bug[]> {
  try {
    const { readFile } = await import("node:fs/promises")
    const parsed = bugFile.safeParse(JSON.parse(await readFile(localFile(), "utf8")))
    return parsed.success ? parsed.data.bugs : []
  } catch {
    return []
  }
}

async function writeLocal(bugs: Bug[]) {
  const { mkdir, rename, writeFile } = await import("node:fs/promises")
  await mkdir(`${process.cwd()}/data`, { recursive: true })
  const temporary = `${localFile()}.tmp`
  await writeFile(temporary, JSON.stringify({ bugs }, null, 2) + "\n", "utf8")
  await rename(temporary, localFile())
}

// The file store has no transactions, so one read-modify-write runs at a time.
let queue: Promise<unknown> = Promise.resolve()

function serialized<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run, run)
  queue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export async function listBugs(): Promise<{ bugs: Bug[]; source: Source }> {
  const mongo = await mongoCollection()
  if (mongo) {
    const documents = await mongo
      .find({})
      .sort({ createdAt: -1 })
      .limit(LIMIT)
      .toArray()
    return { bugs: documents.flatMap(read), source: "mongodb" }
  }

  const bugs = (await readLocal()).toSorted((left, right) => right.createdAt.localeCompare(left.createdAt))
  return { bugs, source: "file" }
}

export async function createBug(input: BugInput): Promise<{ bug: Bug; source: Source }> {
  const report = bug.parse({
    ...input,
    id: crypto.randomUUID(),
    status: "open",
    createdAt: new Date().toISOString(),
  })

  const mongo = await mongoCollection()
  if (mongo) {
    await mongo.insertOne(report)
    return { bug: report, source: "mongodb" }
  }

  await serialized(async () => {
    const bugs = await readLocal()
    await writeLocal([report, ...bugs])
  })
  return { bug: report, source: "file" }
}

export async function setBugStatus(id: string, status: Bug["status"]): Promise<{ changed: boolean; source: Source }> {
  const mongo = await mongoCollection()
  if (mongo) {
    const result = await mongo.updateOne({ id }, { $set: { status } })
    return { changed: result.matchedCount > 0, source: "mongodb" }
  }

  const changed = await serialized(async () => {
    const bugs = await readLocal()
    const report = bugs.find((entry) => entry.id === id)
    if (!report) return false
    await writeLocal(bugs.map((entry) => (entry.id === id ? { ...entry, status } : entry)))
    return true
  })
  return { changed, source: "file" }
}

export async function removeBug(id: string): Promise<{ removed: boolean; source: Source }> {
  const mongo = await mongoCollection()
  if (mongo) {
    const result = await mongo.deleteOne({ id })
    return { removed: result.deletedCount > 0, source: "mongodb" }
  }

  const removed = await serialized(async () => {
    const bugs = await readLocal()
    const remaining = bugs.filter((entry) => entry.id !== id)
    if (remaining.length === bugs.length) return false
    await writeLocal(remaining)
    return true
  })
  return { removed, source: "file" }
}

/** One document, if it is a report this site wrote. Unknown keys, such as Mongo's `_id`, are dropped. */
function read(document: unknown) {
  const parsed = bug.safeParse(document)
  return parsed.success ? [parsed.data] : []
}
