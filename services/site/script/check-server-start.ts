// Starts the built site (`.output/server/index.mjs`) and requests a few pages. Fails when the server
// does not start or a page answers wrongly, so a bundle that only breaks at startup cannot ship: on
// 5 Nov the build, the bundle checks and the deploy dry run all passed for a server chunk that had
// split in two and refused to load.
//
//   bun ./script/check-server-start.ts
import path from "node:path"
import { stageHeaders } from "../src/lib/noindex"

const root = path.resolve(import.meta.dir, "..")
const port = Number(process.env.CHECK_PORT ?? 4319)
// Pages with a status must answer exactly that, others anything but a 5xx. The last two are files the
// server hands out itself (robots.txt from src/lib/robots-txt.ts, the icon from public/). Every page
// must come back as plain HTML (src/static/render.tsx): no hydration keys or markers, no serialized
// data, and one module script, the static pages' own; the not-found page too, in any language, and
// for addresses no route answers.
const pages: {
  path: string
  status?: number
  accept?: string
  location?: string
  noindex?: boolean
  static?: boolean
}[] = [
  { path: "/", status: 200, static: true },
  { path: "/legal", status: 200, static: true },
  { path: "/ja/legal/privacy-policy", status: 200, static: true },
  { path: "/legal/terms-of-service", status: 200, static: true },
  { path: "/plugins", status: 200, static: true },
  { path: "/ja/plugins", status: 200, static: true },
  { path: "/bugs", status: 200, static: true },
  { path: "/bugs/admin", status: 200, static: true },
  { path: "/check-server-start-404", status: 404, static: true },
  { path: "/ja/check-server-start-404", status: 404, static: true },
  { path: "/robots.txt", status: 200 },
  { path: "/favicon.svg", status: 200 },
]

const stage = process.env.STAGE === "production" ? "production" : "dev"
const robots = new Headers(stageHeaders(stage)).get("x-robots-tag") ?? undefined
const base = `http://127.0.0.1:${port}`
const started = performance.now()
const server = Bun.spawn([process.execPath, path.join(root, ".output", "server", "index.mjs")], {
  cwd: root,
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
  stdout: "pipe",
  stderr: "pipe",
})
const output: Promise<void>[] = [
  new Response(server.stdout).text().then((text) => {
    if (text.trim()) process.stdout.write(text)
  }),
  new Response(server.stderr).text().then((text) => {
    if (text.trim()) process.stderr.write(text)
  }),
]

const results = await Promise.resolve()
  .then(() => ready())
  .then(async () => {
    const answers = []
    for (const page of pages) {
      const actual = await fetch(new URL(page.path, base), {
        headers: { accept: page.accept ?? "text/html" },
        redirect: "manual",
      })
        .then(async (response) => {
          const body = await response.text()
          return {
            status: response.status,
            location: response.headers.get("location") ?? undefined,
            robots: response.headers.get("x-robots-tag") ?? undefined,
            hydrated: /data-hk=|_\$HY|\$R\[|entry-client-|<!--\$-->|<!--\/-->/.test(body),
            scripted:
              body.split('<script type="module"').length === 2 &&
              /<script type="module" src="\/_build\/assets\/entry-[\w-]+\.js">/.test(body),
          }
        })
        .catch(() => ({ status: 0, location: undefined, robots: undefined, hydrated: false, scripted: false }))
      answers.push({
        ...page,
        actual: actual.status,
        actualLocation: actual.location,
        actualRobots: actual.robots,
        robots: robots ?? (page.noindex ? "noindex" : undefined),
        hydrated: actual.hydrated,
        scripted: actual.scripted,
      })
    }
    return answers
  })
  .catch((error: unknown) => {
    console.error(`check-server-start: the server did not start: ${error instanceof Error ? error.message : error}`)
    return []
  })
  .finally(() => server.kill())

// The pipes are read to the end after the process exits, so a startup error is printed first.
await Promise.all(output)

const failures = results
  .filter(
    (result) =>
      (result.status ? result.actual !== result.status : result.actual === 0 || result.actual >= 500) ||
      result.actualLocation !== result.location ||
      result.actualRobots !== result.robots ||
      (result.static && (result.hydrated || !result.scripted)),
  )
  .map(
    (result) =>
      `${result.path} answered ${result.actual || "nothing"}${result.status ? `, not ${result.status}` : ""}` +
      (result.actualLocation !== result.location ? ` to ${result.actualLocation}, not ${result.location}` : "") +
      (result.actualRobots !== result.robots
        ? ` with X-Robots-Tag ${result.actualRobots ?? "absent"} in ${stage}`
        : "") +
      (result.static && result.hydrated ? " with the hydrated app's markup, not as a static page" : "") +
      (result.static && !result.scripted ? " without the static pages' script as its only module script" : ""),
  )
if (failures.length) {
  console.error(`check-server-start: FAILED\n${failures.map((line) => `  ${line}`).join("\n")}`)
  process.exit(1)
}
if (!results.length) process.exit(1)
const answered = results.map((result) => `${result.path} ${result.actual}`).join(", ")
console.log(
  `check-server-start: the built server starts; ${answered}; X-Robots-Tag ${robots ?? "absent"}; ${Math.round(performance.now() - started)} ms`,
)

/** Waits for the server to accept requests, then for the home page to answer as a page. */
async function ready() {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`the server exited with code ${server.exitCode}`)
    const answer = await fetch(new URL("/", base), { signal: AbortSignal.timeout(5_000) }).catch(() => undefined)
    if (answer?.ok) return
    await Bun.sleep(100)
  }
  throw new Error("the server did not answer within 60s")
}
