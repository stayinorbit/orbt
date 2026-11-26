import { readdir } from "node:fs/promises"
import path from "node:path"
import { ignoredPath } from "../src/path"

/**
 * Publish a folder to a running Hub from a terminal, instead of the browser's folder picker.
 *
 *   bun run publish ./my-project --hub http://127.0.0.1:4097/hub --token orbt_…
 *
 * A token is required: a bare handle would let anyone publish as anyone. Create one at
 * <hub>/tokens. node_modules, .git, dist and dotenv files are skipped, like a browser upload.
 */
const args = process.argv.slice(2)
const flag = (name: string) =>
  args.indexOf(`--${name}`) === -1 ? undefined : args[args.indexOf(`--${name}`) + 1]
const tokenFile = path.join(import.meta.dir, "..", ".orbt-hub-token")
const directory =
  args.find((arg, index) => !arg.startsWith("--") && !(index > 0 && args[index - 1].startsWith("--"))) ?? "."
const hub = (flag("hub") ?? process.env.ORBT_HUB_URL ?? "http://127.0.0.1:4097").replace(/\/+$/, "")
const token =
  flag("token") ??
  process.env.ORBT_HUB_TOKEN ??
  (await Bun.file(tokenFile).text().catch(() => "")).trim()
const name = flag("name") ?? path.basename(path.resolve(directory))
const project = flag("project")?.replace(/^@/, "")
const branch = flag("branch") ?? "main"
const target = project ? project.split("/") : undefined

if (!token?.startsWith("orbt_")) {
  console.error(`A token is required. Create one at ${hub}/tokens, then pass --token orbt_…`)
  console.error("or set ORBT_HUB_TOKEN, or run `bun run login --handle <name>` once.")
  process.exit(1)
}

if (project && target?.length !== 2) {
  console.error("--project takes @handle/slug, for example --project @nik/orbit-kit.")
  process.exit(1)
}

const files = (await collect(directory)).filter((file) => !ignoredPath(file))
if (files.length === 0) {
  console.error(`No publishable files in ${path.resolve(directory)}.`)
  process.exit(1)
}

const form = new FormData()
form.set("message", flag("message") ?? "Published from the Orbt CLI")
if (project) {
  form.set("branch", branch)
} else {
  form.set("name", name)
  form.set("description", flag("description") ?? "")
  form.set("visibility", flag("private") ? "private" : "public")
}
for (const file of files) {
  form.append("paths", file)
  form.append("files", Bun.file(path.join(directory, file)), file)
}

const url = project ? `${hub}/@${target?.[0]}/${target?.[1]}/new-version` : `${hub}/upload`
const upload = await fetch(url, {
  method: "POST",
  redirect: "manual",
  headers: { authorization: `Bearer ${token}` },
  body: form,
})
if (upload.status === 401) {
  console.error(`Hub did not accept that token (401). Create a new one at ${hub}/tokens.`)
  process.exit(1)
}
if (upload.status !== 303) {
  console.error(`Hub refused the upload (${upload.status}).`)
  console.error((await upload.text()).slice(0, 800))
  process.exit(1)
}

const location = upload.headers.get("location") ?? "/"
const published = new URL(location, `${new URL(hub).origin}/`)
console.log(
  project
    ? `Published ${files.length} files to ${project} on ${branch}`
    : `Published ${files.length} files as a new project`,
)
console.log(published.toString())

async function collect(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(path.join(root, prefix), { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) return ignoredPath(relative) ? [] : collect(root, relative)
      return entry.isFile() ? [relative] : []
    }),
  )
  return nested.flat()
}
