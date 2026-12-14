// Serves the production build that script/build.ts wrote (.output) for strobe benches (strobe.json
// `serve`): the same Node server `bun start` runs, on the port the bench asks for.
//
//   bun perf/serve.ts --port 4300
import path from "node:path"
import { parseArgs } from "node:util"

const args = parseArgs({ options: { port: { type: "string", default: "4300" } } })
const root = path.resolve(import.meta.dir, "..")
const server = Bun.spawn([process.execPath, path.join(root, ".output", "server", "index.mjs")], {
  cwd: root,
  env: { ...process.env, PORT: args.values.port, HOST: "127.0.0.1" },
  stdout: "inherit",
  stderr: "inherit",
})
console.log(`perf/serve: the built site at http://127.0.0.1:${args.values.port}`)
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill())
process.exit(await server.exited)
