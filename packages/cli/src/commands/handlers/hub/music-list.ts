import { log } from "@clack/prompts"
import { Effect, Option } from "effect"
import { EOL } from "node:os"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { errorMessage } from "../../../util/error"

export default Runtime.handler(
  Commands.commands.hub.commands.music.commands.list,
  Effect.fn("cli.hub.music.list")((input) =>
    Effect.gen(function* () {
      const hubBase = Option.getOrElse(input.hub, () => process.env.ORBT_HUB_URL || "https://hub.orbt.dev")
      const genre = Option.getOrUndefined(input.genre)
      const url = new URL(`${hubBase}/api/music/tracks`)
      if (genre) url.searchParams.set("genre", genre)

      const tracks = yield* Effect.tryPromise({
        try: async () => {
          const res = await fetch(url.toString())
          if (!res.ok) throw new Error(`Hub returned HTTP ${res.status}`)
          return (await res.json()) as Array<{
            id: string
            title: string
            artist: string
            genre: string
            duration: number
            license: string
            plays: number
          }>
        },
        catch: (cause) => cause,
      })

      if (tracks.length === 0) {
        log.info("No tracks found on Hub.")
        return
      }

      log.info(`Found ${tracks.length} track(s) on Orbt Hub:`)
      for (const t of tracks) {
        process.stdout.write(
          `• ${t.title} — ${t.artist} [${t.genre}] (${t.license}) | ${hubBase}/api/music/tracks/${t.id}/stream` + EOL,
        )
      }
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
