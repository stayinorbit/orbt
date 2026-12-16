// Writes src/lib/release-assets.json: the installer files on the pinned Orbt GitHub release. The home
// page shows a download button only for a platform whose build is actually published. Uses
// GITHUB_TOKEN when set, and keeps the previous list when GitHub cannot be reached so an outage does
// not empty the buttons. Set ORBT_RELEASE_TAG to point at another release.
import path from "node:path"

const root = path.resolve(import.meta.dir, "..")
const tag = process.env.ORBT_RELEASE_TAG ?? "S1.1.1"
const api = `https://api.github.com/repos/stayinorbit/orbt-release/releases/tags/${encodeURIComponent(tag)}`
const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": "Orbt-Site",
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
}
const response = await fetch(api, { headers, signal: AbortSignal.timeout(10_000) }).catch(() => undefined)
const release = response?.ok ? await response.json().catch(() => undefined) : undefined

const file = path.join(root, "src/lib/release-assets.json")
const previous: { tag?: string; assets?: string[] } = await Bun.file(file).json().catch(() => ({}))
const assets = Array.isArray(release?.assets)
  ? release.assets
      .map((asset: { name?: unknown }) => (typeof asset.name === "string" ? asset.name : undefined))
      .filter((name: string | undefined): name is string => !!name)
  : previous.assets

await Bun.write(file, `${JSON.stringify({ tag, assets: assets ?? [] }, null, 2)}\n`)
console.log(`release assets: ${tag}, ${assets?.length ?? 0} file${assets?.length === 1 ? "" : "s"}`)
