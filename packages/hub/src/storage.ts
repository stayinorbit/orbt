import { createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"

export type BlobStore = {
  put(bytes: Uint8Array): Promise<string>
  get(hash: string): Promise<Uint8Array<ArrayBuffer>>
  /** Streams from disk, so archives never hold a whole version in memory. */
  stream(hash: string): ReadableStream<Uint8Array>
  has(hash: string): Promise<boolean>
  remove(hash: string): Promise<void>
}

const hashPattern = /^[a-f0-9]{64}$/

function assertHash(hash: string): void {
  if (!hashPattern.test(hash)) throw new Error("Invalid blob hash")
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  )
}

/**
 * Content-addressed blob storage on local disk. Identical files are written once.
 * Swap this implementation for S3 or R2 later; the interface does not change.
 */
export function createLocalStore(root: string): BlobStore {
  const blobs = path.join(root, "blobs")
  const temp = path.join(root, "tmp")
  const file = (hash: string) => path.join(blobs, hash.slice(0, 2), hash.slice(2, 4), hash)

  return {
    async put(bytes) {
      const hash = createHash("sha256").update(bytes).digest("hex")
      const target = file(hash)
      if (await exists(target)) return hash
      await mkdir(path.dirname(target), { recursive: true })
      await mkdir(temp, { recursive: true })
      const staging = path.join(temp, `${hash}.${randomUUID()}`)
      await writeFile(staging, bytes)
      await rename(staging, target)
      return hash
    },
    async get(hash) {
      assertHash(hash)
      return new Uint8Array(await readFile(file(hash)))
    },
    stream(hash) {
      assertHash(hash)
      return Bun.file(file(hash)).stream()
    },
    async has(hash) {
      assertHash(hash)
      return exists(file(hash))
    },
    async remove(hash) {
      assertHash(hash)
      await rm(file(hash), { force: true })
    },
  }
}
