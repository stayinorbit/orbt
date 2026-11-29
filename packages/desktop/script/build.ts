#!/usr/bin/env bun
import { $ } from "bun"
import { exists } from "node:fs/promises"
import path from "node:path"
import { copyBuiltCliToResources, downloadCliToResources, getCurrentCli, resolveChannel, versionFile, windowsify } from "./utils"
import { verifyBundles } from "./verify-bundles"

// Prepares resources/ (icons, metainfo, the bundled CLI) for ORBT_CHANNEL and builds the app into out/.
// The CLI comes from ../cli/dist when it holds the target; otherwise dev downloads the published dev CLI,
// beta the beta CLI, and prod fails.
const dir = path.resolve(import.meta.dir, "..")

const cli = path.resolve(dir, "../cli/dist")

const channel = resolveChannel()

process.chdir(dir)

await $`bun ./script/copy-icons.ts ${channel}`

await $`bun ./script/copy-metainfo.ts ${channel}`

const built = await exists(path.join(cli, getCurrentCli().package.replace("@opencode/", "")))

if (channel === "prod" && !built)
  throw new Error(`Production desktop builds bundle the CLI from ${cli}; build it first`)

if (built) await copyBuiltCliToResources(cli)

// A branch build of the CLI registers itself as service-<branch>.json, which a packaged desktop never
// reads, so the app would start and then time out waiting for a background service.
if (channel === "prod" && built) {
  const version = (await Bun.file(versionFile(windowsify("resources/orbt-cli"))).text()).trim()

  if (version.startsWith("0.0.0-"))
    throw new Error(
      `Production desktop builds need a release CLI, but resources/orbt-cli is ${version}. ` +
        "Rebuild packages/cli with ORBT_CHANNEL=latest and ORBT_VERSION=<desktop version> first.",
    )
}

if (!built) await downloadCliToResources(channel === "beta" ? "beta" : undefined)

await $`bunx electron-vite build`

await verifyBundles(path.join(dir, "out"))
