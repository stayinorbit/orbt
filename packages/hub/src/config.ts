import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const data = process.env.ORBT_HUB_DATA ?? path.join(os.homedir(), ".orbt-hub")

/** A per-installation cookie secret, so no shared default can be forged. */
function loadSecret(): string {
  const file = path.join(data, "secret")
  if (existsSync(file)) return readFileSync(file, "utf8").trim()
  mkdirSync(data, { recursive: true })
  const secret = randomBytes(32).toString("hex")
  writeFileSync(file, secret, { mode: 0o600 })
  return secret
}

/**
 * A path prefix such as "/hub", for when the Orbt site proxies this server under its own
 * origin. Accepts "hub" too, because Git Bash on Windows rewrites a leading slash into a
 * Windows path before Bun sees it.
 */
function basePath(): string {
  const raw = (process.env.ORBT_HUB_BASE ?? "").trim().replace(/\/+$/, "")
  if (!raw) return ""
  const name = raw.includes(":") || raw.includes("\\") ? path.posix.basename(raw.replaceAll("\\", "/")) : raw
  const value = name.startsWith("/") ? name : `/${name}`
  return /^\/[A-Za-z0-9._-]+$/.test(value) ? value : ""
}

export const config = {
  host: process.env.ORBT_HUB_HOST ?? "127.0.0.1",
  port: Number(process.env.ORBT_HUB_PORT ?? 4097),
  base: basePath(),
  data,
  /** Empty means anyone can create a handle. Set it to make sign-up invite-only. */
  invite: process.env.ORBT_HUB_INVITE ?? "",
  /** Local-only escape hatch: lets handles created before passwords set one at /claim. */
  claim: process.env.ORBT_HUB_CLAIM === "1",
  /** Signs the session cookie. Generated once and stored in the data directory. */
  secret: process.env.ORBT_HUB_SECRET ?? loadSecret(),
  limits: {
    files: 400,
    fileBytes: 2 * 1024 * 1024,
    totalBytes: 20 * 1024 * 1024,
    previewBytes: 200 * 1024,
  },
}
