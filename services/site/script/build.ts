// Builds the site into `.output` for any Node host: the SolidStart server
// (`.output/server/index.mjs`, run with `bun start` or `node .output/server/index.mjs`) and
// `.output/public` for the files it serves. No host is assumed.
//
//   bun script/build.ts [--mode dev|production]
import { appendFile, cp, rm } from "node:fs/promises"
import path from "node:path"
import { inBucket } from "../src/lib/media"
import { stageHeaders } from "../src/lib/noindex"
import { retainAssets } from "./retain-assets"

const root = path.resolve(import.meta.dir, "..")
const modeIndex = process.argv.indexOf("--mode")
const mode = modeIndex === -1 ? "production" : process.argv[modeIndex + 1]
if (mode !== "dev" && mode !== "production") throw new Error(`Unknown --mode ${mode}; use dev or production`)
const origin = process.env.SITE_URL ?? (mode === "dev" ? "https://dev.orbt.dev" : "https://orbt.dev")
// The package's own binaries (vite) for every step, as a package script would have.
const env = {
  ...process.env,
  // The stage every server process of this build must run with (lib/resource.ts).
  STAGE: mode,
  PATH: `${path.join(root, "node_modules", ".bin")}${path.delimiter}${process.env.PATH ?? ""}`,
}

// David's build, plus the files the site serves at fixed URLs (/openapi.json, /config.json).
await Bun.$`bun run generate`.cwd(root).env(env)
await Bun.$`bun ./script/build-stamp.ts`.cwd(root).env(env)
await Bun.$`bun ./script/github-snapshot.ts`.cwd(root).env(env)
await requireSnapshot()
await Bun.$`bun ./script/release-assets.ts`.cwd(root).env(env)
await Bun.$`bun ./script/og.ts`.cwd(root).env(env)
await Bun.$`bun ./textjs/script/build.ts`.cwd(root).env(env)
await Bun.$`vite build`.cwd(root).env(env)
// Nitro writes a Node server to `.output` by default, or `.vercel/output` under the Vercel preset
// (vite.config.ts). Both layouts are checked the same way; Vercel's function entry has no plain
// Node start script to run, so the startup check only runs for the Node server.
const preset = process.env.NITRO_PRESET ?? (process.env.VERCEL ? "vercel" : "node-server")
const vercel = preset === "vercel"
const outputDir = path.join(root, vercel ? ".vercel/output" : ".output")
const publicDir = path.join(outputDir, vercel ? "static" : "public")
const serverDir = path.join(outputDir, vercel ? "functions/__server.func" : "server")
await Bun.$`bun ./script/check-server-bundle.ts ${serverDir}`.cwd(root).env(env)
await Bun.$`bun ./script/check-client-bundle.ts ${publicDir}`.cwd(root).env(env)
await Bun.$`bun ./script/check-css-output.ts ${publicDir}`.cwd(root).env(env)

// Heavy media is never a site asset; it is served from the files bucket (src/lib/media.ts). The copy
// is what an upload to that bucket ships.
const assets = path.join(root, "dist", "assets")
const output = publicDir
await rm(assets, { recursive: true, force: true })
await cp(output, assets, {
  recursive: true,
  filter: (file) => !inBucket(path.relative(output, file)),
})
// Glob reports Windows paths with backslashes; the fixed URLs below use forward slashes.
const shipped = (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: assets, dot: true }))).map((file) =>
  file.replaceAll("\\", "/"),
)
// Every opencode.json and V1 TUI config names these as its $schema; /openapi.json is the protocol's.
// The V2 config names /v2/cli.json.
const fixed = ["config.json", "tui.json", "openapi.json", "v2/cli.json"].filter(
  (file) => !shipped.includes(file),
)
if (fixed.length) throw new Error(`fixed-URL files missing from the site's assets: ${fixed.join(", ")}`)
// The stage's headers for the files the server hands out itself; its own responses get them from
// src/lib/noindex.ts. A CDN or reverse proxy in front of the site reads this file if it understands
// the format, and ignores it otherwise.
const headers = Object.entries(stageHeaders(mode)).map(([name, value]) => `  ${name}: ${value}\n`)
if (headers.length) await appendFile(path.join(output, "_headers"), `\n/*\n${headers.join("")}\n`)
// Open pages from earlier builds keep loading their code after this deploy (script/retain-assets.ts).
await retainAssets(output, origin)
// The bundle checks read the files; this starts the built server and loads pages.
if (!vercel) await Bun.$`bun ./script/check-server-start.ts`.cwd(root).env(env)
console.log(`site: built ${vercel ? ".vercel/output" : ".output"} for ${origin} (${mode}), ${shipped.length} assets`)

/** In CI the snapshot is what /changelog.json serves when GitHub fails, so it must have releases. */
async function requireSnapshot() {
  const snapshot = await Bun.file(path.join(root, "src/lib/github-snapshot.json"))
    .json()
    .catch(() => ({}))
  const releases = Array.isArray(snapshot.releases) ? snapshot.releases.length : 0
  if (releases > 0) return
  if (process.env.CI) throw new Error("github-snapshot.json has no releases; set GITHUB_TOKEN for the build")
  console.warn("site: github-snapshot.json has no releases (GitHub rate limit?); /changelog.json has no fallback")
}
