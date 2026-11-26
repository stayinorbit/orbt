import { autocomplete, cancel, intro, isCancel, log, outro } from "@clack/prompts"
import { OpenCode } from "@opencode/client"
import { Service } from "@opencode/client/effect/service"
import { openUrl } from "@opencode/util/open"
import { Effect, Option } from "effect"
import { EOL } from "node:os"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServerConnection } from "../../../services/server-connection"
import { errorMessage } from "../../../util/error"

export default Runtime.handler(
  Commands.commands.session.commands.share,
  Effect.fn("cli.session.share")((input) =>
    Effect.gen(function* () {
      const requested = Option.getOrUndefined(input.session)
      const hubBase = Option.getOrElse(input.hub, () => process.env.ORBT_HUB_URL || "https://hub.orbt.dev")

      if (!requested && !process.stdin.isTTY) {
        yield* Effect.fail(new Error("Pass a session ID when running without an interactive terminal"))
      }

      const server = yield* ServerConnection.resolve()
      const client = OpenCode.make({
        baseUrl: server.endpoint.url,
        headers: Service.headers(server.endpoint),
      })

      const sessionID = requested
        ? requested
        : yield* Effect.gen(function* () {
            intro("Share session to Orbt Hub", { output: process.stderr })
            const location = yield* Effect.tryPromise({
              try: () => client.location.get({ location: { directory: process.cwd() } }),
              catch: (cause) => cause,
            })
            const page = yield* Effect.tryPromise({
              try: () =>
                client.session.list({
                  directory: location.directory,
                  parentID: null,
                  order: "desc",
                  limit: 50,
                }),
              catch: (cause) => cause,
            })
            if (page.data.length === 0) {
              log.error("No sessions found", { output: process.stderr })
              outro("Done", { output: process.stderr })
              return undefined
            }
            const selected = yield* Effect.tryPromise({
              try: () =>
                autocomplete({
                  message: "Select session to share",
                  maxItems: 10,
                  options: page.data.map((session) => ({
                    label: session.title,
                    value: session.id,
                    hint: `${new Date(session.time.updated).toLocaleString()} - ${session.id.slice(-8)}`,
                  })),
                  output: process.stderr,
                }),
              catch: (cause) => cause,
            })
            if (isCancel(selected)) {
              cancel("Cancelled", { output: process.stderr })
              process.exitCode = 130
              return undefined
            }
            outro("Summarizing session...", { output: process.stderr })
            return selected
          })

      if (!sessionID) return

      const exportData = yield* Effect.tryPromise({
        try: () => client.experimental.session.export({ sessionID, sanitize: false }),
        catch: (cause) => cause,
      })

      const title = exportData.info.title || "Orbt Session"
      const lines = [`# ${title}`, "", "Shared from an interactive Orbt session.", ""]

      for (const msg of exportData.messages || []) {
        if (msg.type !== "user" && msg.type !== "assistant") continue
        const text =
          msg.type === "user"
            ? (msg as any).text
            : ((msg as any).content || [])
                .filter((p: any) => p.type === "text")
                .map((p: any) => p.text)
                .join("\n")
        if (text?.trim()) {
          lines.push(`## ${msg.type === "user" ? "User" : "Assistant"}`, "", text.trim(), "")
        }
      }

      const markdown = lines.length > 4 ? lines.join("\n") : `Shared session \`${sessionID}\``

      // POST to Hub share endpoint
      const result = yield* Effect.tryPromise({
        try: async () => {
          const res = await fetch(`${hubBase}/api/sessions/share`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionID, title, markdown }),
          })
          if (!res.ok) throw new Error(`Hub returned HTTP ${res.status}`)
          return (await res.json()) as { url?: string; fullUrl?: string }
        },
        catch: (cause) => cause,
      })

      const link = result.fullUrl || `${hubBase}${result.url}`
      log.success(`Session published to Orbt Hub: ${link}`, { output: process.stderr })
      process.stdout.write(link + EOL)
      yield* Effect.tryPromise({
        try: () => openUrl(link),
        catch: () => {},
      })
    }).pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          process.stderr.write(errorMessage(error) + EOL)
          process.exitCode = 1
        }),
      ),
    ),
  ),
)
