import { chmod } from "node:fs/promises"
import path from "node:path"

/**
 * Sign a terminal in once and keep the token locally.
 *
 *   bun run login --handle nik
 *
 * The password comes from ORBT_HUB_PASSWORD or a prompt, so it never sits in shell history.
 * The token is written to packages/hub/.orbt-hub-token (gitignored) and used by `publish`.
 */
const args = process.argv.slice(2)
const flag = (name: string) =>
  args.indexOf(`--${name}`) === -1 ? undefined : args[args.indexOf(`--${name}`) + 1]

const hub = (flag("hub") ?? process.env.ORBT_HUB_URL ?? "http://127.0.0.1:4097/hub").replace(/\/+$/, "")
const handle = (flag("handle") ?? process.env.ORBT_HUB_HANDLE ?? "").toLowerCase()
const password = flag("password") ?? process.env.ORBT_HUB_PASSWORD ?? (await prompt("Password: "))

if (!handle) {
  console.error("Pass --handle <name> or set ORBT_HUB_HANDLE.")
  process.exit(1)
}

const response = await fetch(`${hub}/api/v1/hub/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ handle, password }),
})

if (response.status !== 201) {
  const detail = await response.text()
  console.error(`Login failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : "."}`)
  process.exit(1)
}

const { token } = (await response.json()) as { token: string }
const file = path.join(import.meta.dir, "..", ".orbt-hub-token")
await Bun.write(file, `${token}\n`)
await chmod(file, 0o600).catch(() => undefined)
console.log(`Logged in as @${handle}. Token saved to ${file}.`)
console.log(`Hub: ${hub}`)

async function prompt(label: string): Promise<string> {
  if (!process.stdin.isTTY) return ""
  process.stdout.write(label)
  const value = await new Promise<string>((resolve) => {
    process.stdin.setRawMode?.(true)
    let input = ""
    const onData = (data: Buffer) => {
      const text = data.toString()
      if (text.includes("\r") || text.includes("\n")) {
        process.stdin.off("data", onData)
        process.stdin.setRawMode?.(false)
        process.stdout.write("\n")
        resolve(input)
        return
      }
      if (text === "\u0003") process.exit(1)
      input += text
    }
    process.stdin.on("data", onData)
  })
  return value
}
