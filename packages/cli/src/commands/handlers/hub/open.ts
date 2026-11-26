import { log } from "@clack/prompts"
import { openUrl } from "@opencode/util/open"
import { Effect, Option } from "effect"
import { EOL } from "node:os"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { errorMessage } from "../../../util/error"

export default Runtime.handler(
  Commands.commands.hub.commands.open,
  Effect.fn("cli.hub.open")((input) =>
    Effect.gen(function* () {
      const hubUrl = Option.getOrElse(input.hub, () => process.env.ORBT_HUB_URL || "https://hub.orbt.dev")
      log.info(`Opening Orbt Hub: ${hubUrl}`)
      yield* Effect.tryPromise({
        try: () => openUrl(hubUrl),
        catch: (cause) => cause,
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
