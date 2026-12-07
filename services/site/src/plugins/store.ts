import path from "node:path"
import raw from "../../data/plugins.json?raw"
import { Resource } from "#resource"
import { registry, type PluginEntry } from "./schema"

/** Where the registry came from. The admin page shows it. */
export type Source = "github" | "file" | "snapshot"

export type RegistryRead = {
  readonly plugins: PluginEntry[]
  readonly source: Source
}

const CACHE_MS = 15_000

let cache: { at: number; value: RegistryRead } | undefined

/** A Worker secret or a process environment variable, whichever this runtime has. */
export function secret(name: string) {
  try {
    return Resource[name].value
  } catch {
    return undefined
  }
}

export function adminToken() {
  return secret("PLUGIN_ADMIN_TOKEN")
}

type Github = { repo: string; token: string; path: string; branch: string }

function github(): Github | undefined {
  const repo = secret("PLUGIN_REGISTRY_REPO")
  const token = secret("GITHUB_TOKEN")
  if (!repo || !token) return undefined
  return {
    repo,
    token,
    path: secret("PLUGIN_REGISTRY_PATH") ?? "services/site/data/plugins.json",
    branch: secret("PLUGIN_REGISTRY_BRANCH") ?? "main",
  }
}

/** The file the local backend reads and writes. Relative to the site's working directory. */
export function registryFile() {
  return path.join(process.cwd(), "data", "plugins.json")
}

/** The file backend is a development convenience; a deployed site reads and writes through GitHub. */
function local() {
  return Resource.App.stage !== "production"
}

/** The registry bundled at build time, the last fallback. */
export function snapshot(): PluginEntry[] {
  return registry.parse(JSON.parse(raw)).plugins
}

async function githubRead(config: Github) {
  const response = await fetch(
    `https://api.github.com/repos/${config.repo}/contents/${config.path}?ref=${encodeURIComponent(config.branch)}`,
    {
      headers: {
        authorization: `Bearer ${config.token}`,
        accept: "application/vnd.github+json",
        "user-agent": "orbt-site",
      },
    },
  )
  // A registry that is not committed yet starts from the bundled seed, so the first save keeps it.
  if (response.status === 404) return { plugins: snapshot(), sha: undefined as string | undefined }
  if (!response.ok) throw new Error(`GitHub read failed (${response.status})`)
  const body = (await response.json()) as { content: string; sha: string }
  const text = new TextDecoder().decode(
    Uint8Array.from(atob(body.content.replace(/\s/g, "")), (char) => char.charCodeAt(0)),
  )
  return { plugins: registry.parse(JSON.parse(text)).plugins, sha: body.sha as string | undefined }
}

async function fileRead() {
  const { readFile } = await import("node:fs/promises")
  return registry.parse(JSON.parse(await readFile(registryFile(), "utf8"))).plugins
}

/**
 * The current registry. A configured GitHub backend is authoritative and its failures are thrown, so a
 * maintainer never edits a stale copy. Without one, the local file answers, then the bundled seed.
 */
export async function readRegistry(): Promise<RegistryRead> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
  const config = github()
  const value: RegistryRead = config
    ? { plugins: (await githubRead(config)).plugins, source: "github" }
    : local()
      ? await fileRead().then(
          (plugins) => ({ plugins, source: "file" as const }),
          () => ({ plugins: snapshot(), source: "snapshot" as const }),
        )
      : { plugins: snapshot(), source: "snapshot" }
  cache = { at: Date.now(), value }
  return value
}

export async function writeRegistry(plugins: PluginEntry[]): Promise<Source> {
  const config = github()
  if (config) {
    const current = await githubRead(config)
    const response = await fetch(`https://api.github.com/repos/${config.repo}/contents/${config.path}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${config.token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "user-agent": "orbt-site",
      },
      body: JSON.stringify({
        message: "chore(plugins): update the registry",
        content: encodeBase64(JSON.stringify({ plugins }, null, 2) + "\n"),
        branch: config.branch,
        ...(current.sha ? { sha: current.sha } : {}),
      }),
    })
    if (!response.ok) throw new Error(`GitHub write failed (${response.status})`)
    cache = undefined
    return "github"
  }

  if (!local())
    throw new Error(
      "Saving needs GITHUB_TOKEN and PLUGIN_REGISTRY_REPO on the site Worker; the file backend runs only in development.",
    )

  const { mkdir, writeFile } = await import("node:fs/promises")
  await mkdir(path.dirname(registryFile()), { recursive: true })
  await writeFile(registryFile(), JSON.stringify({ plugins }, null, 2) + "\n", "utf8")
  cache = undefined
  return "file"
}

function encodeBase64(text: string) {
  let binary = ""
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}
