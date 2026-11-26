import { OpenCode, type SessionStatsInfo } from "@opencode/client"
import { Service } from "@opencode/client/effect/service"
import { Effect, Option } from "effect"
import { EOL, hostname } from "node:os"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { ServerConnection } from "../../services/server-connection"
import { errorMessage } from "../../util/error"
import { request } from "./stats"

const DAY = 86_400_000

const day = (time: number) => new Date(time).toISOString().slice(0, 10)

const usd = (micros: number) => {
  if (micros === 0) return "$0"
  const value = micros / 1_000_000
  return `$${value.toFixed(value < 0.01 ? 4 : 2)}`
}

type Entry = {
  providerID: string
  modelID: string
  variant?: string
  day: string
  calls: number
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
  cost: number
}

type SyncResponse = {
  ok: true
  accepted: number
  created: number
  updated: number
  balance: { totalMicros: number }
  spend: { today: number; month: number }
  blocked: Array<{ name: string; limitMicros: number; spentMicros: number }>
}

const handler = Effect.fn("cli.console.sync")(function* (
  input: Runtime.Input<typeof Commands.commands.console.commands.sync>,
) {
  const url = (Option.getOrUndefined(input.url) ?? process.env.ORBT_CONSOLE_URL ?? "http://127.0.0.1:4098").replace(
    /\/+$/,
    "",
  )
  const token = Option.getOrUndefined(input.token) ?? process.env.ORBT_CONSOLE_TOKEN
  if (!token) return yield* Effect.fail(new Error("Pass --token or set ORBT_CONSOLE_TOKEN to a Console ingest token."))

  const source = Option.getOrUndefined(input.source) ?? "orbt"
  const project = Option.getOrUndefined(input.project)
  const server = yield* ServerConnection.resolve()
  const client = OpenCode.make({ baseUrl: server.endpoint.url, headers: Service.headers(server.endpoint) })

  const projectID =
    project === "."
      ? yield* request(server.endpoint.url, (signal) =>
          client.location
            .get({ location: { directory: process.cwd() } }, { signal })
            .then((location) => location.project.id),
        )
      : project

  const now = Date.now()
  const today = Date.parse(`${day(now)}T00:00:00.000Z`)
  const windows = Array.from({ length: input.days }, (_, index) => today - (input.days - 1 - index) * DAY)

  // One request per day keeps the per-day, per-model split exact without widening the
  // public stats response. Requests are small because tool detail is off.
  const results = yield* Effect.forEach(
    windows,
    (from) =>
      request(server.endpoint.url, (signal) =>
        client.experimental.session.stats(
          {
            from,
            to: from + DAY,
            project: projectID,
            timezone: "UTC",
            tools: "none",
          },
          { signal },
        ),
      ).pipe(Effect.map((stats) => ({ from, stats }))),
    { concurrency: 4 },
  )

  const entries = results.flatMap(({ from, stats }) => toEntries(from, stats))
  if (entries.length === 0) {
    process.stdout.write(`No model usage in the last ${input.days} day${input.days === 1 ? "" : "s"}.${EOL}`)
    return
  }

  const total = entries.reduce((sum, entry) => sum + entry.cost, 0)
  if (input["dry-run"]) {
    process.stdout.write(
      `Would send ${entries.length} model-day rows (${usd(Math.round(total * 1_000_000))}) from ${server.endpoint.url} to ${url}.${EOL}`,
    )
    return
  }

  const response = yield* Effect.tryPromise({
    try: () =>
      fetch(`${url}/api/v1/usage`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ source, device: hostname(), entries }),
        signal: AbortSignal.timeout(30_000),
      }),
    catch: (cause) => new Error(`Could not reach Console at ${url}`, { cause }),
  })
  const payload = yield* Effect.tryPromise({
    try: () => response.json() as Promise<SyncResponse & { message?: string }>,
    catch: () => new Error("Console returned a response that was not JSON."),
  })
  if (!response.ok) return yield* Effect.fail(new Error(payload.message ?? `Console rejected the sync (${response.status}).`))

  const days = new Set(entries.map((entry) => entry.day)).size
  process.stdout.write(
    `${payload.created} new and ${payload.updated} updated model-day rows across ${days} day${days === 1 ? "" : "s"}.${EOL}`,
  )
  process.stdout.write(
    `Spend today ${usd(payload.spend.today)} · this month ${usd(payload.spend.month)} · balance ${usd(payload.balance.totalMicros)}${EOL}`,
  )
  if (payload.blocked.length > 0)
    process.stdout.write(
      `Reached ${payload.blocked.length} spend rule${payload.blocked.length === 1 ? "" : "s"}: ${payload.blocked
        .map((cap) => `${cap.name} (${usd(cap.spentMicros)} / ${usd(cap.limitMicros)})`)
        .join(", ")}${EOL}`,
    )
})

function toEntries(from: number, stats: SessionStatsInfo): Entry[] {
  return stats.models.flatMap((model) => {
    if (!model.model.providerID || !model.model.id) return []
    return [
      {
        providerID: model.model.providerID,
        modelID: model.model.id,
        variant: model.model.variant,
        day: day(from),
        calls: model.steps,
        input: model.tokens.input,
        output: model.tokens.output,
        reasoning: model.tokens.reasoning,
        cacheRead: model.tokens.cache.read,
        cacheWrite: model.tokens.cache.write,
        cost: model.cost,
      },
    ]
  })
}

export default Runtime.handler(Commands.commands.console.commands.sync, (input) =>
  handler(input).pipe(
    Effect.catch((error) =>
      Effect.sync(() => {
        process.stderr.write(errorMessage(error) + EOL)
        process.exitCode = 1
      }),
    ),
  ),
)
