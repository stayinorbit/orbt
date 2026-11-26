import { intro, log, outro } from "@clack/prompts"
import { Effect, Option } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { EOL } from "node:os"
import path from "node:path"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { errorMessage } from "../../../util/error"

export default Runtime.handler(
  Commands.commands.hub.commands.music.commands.upload,
  Effect.fn("cli.hub.music.upload")((input) =>
    Effect.gen(function* () {
      const filePath = path.resolve(process.cwd(), input.file)
      if (!existsSync(filePath)) {
        yield* Effect.fail(new Error(`File not found: ${filePath}`))
      }

      const hubBase = Option.getOrElse(input.hub, () => process.env.ORBT_HUB_URL || "https://hub.orbt.dev")
      const title = Option.getOrElse(input.title, () => path.basename(filePath, path.extname(filePath)))
      const artist = Option.getOrElse(input.artist, () => "Community Developer")
      const genre = Option.getOrElse(input.genre, () => "ambient")
      const ext = path.extname(filePath).replace(/^\./, "") || "mp3"

      intro(`Uploading music track to Orbt Hub: ${title}`, { output: process.stderr })

      const fileBuffer = readFileSync(filePath)
      const fileSize = fileBuffer.length
      const chunkSize = 1024 * 512 // 512 KB
      const totalChunks = Math.ceil(fileSize / chunkSize)
      const uploadID = "cli_track_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8)

      let createdTrack: any = null

      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize
        const end = Math.min(fileSize, start + chunkSize)
        const slice = fileBuffer.subarray(start, end)
        const pct = Math.round(((i + 1) / totalChunks) * 100)

        log.message(`Chunk ${i + 1}/${totalChunks} (${pct}%)`, { output: process.stderr })

        const formData = new FormData()
        formData.append("uploadID", uploadID)
        formData.append("chunkIndex", String(i))
        formData.append("totalChunks", String(totalChunks))
        formData.append("title", title)
        formData.append("artist", artist)
        formData.append("genre", genre)
        formData.append("license", "CC0")
        formData.append("ext", ext)
        formData.append("chunk", new Blob([slice]), `part_${i}`)

        const res = yield* Effect.tryPromise({
          try: async () => {
            const r = await fetch(`${hubBase}/api/music/upload/chunk`, {
              method: "POST",
              body: formData,
            })
            if (!r.ok) throw new Error(`Upload failed with HTTP ${r.status}`)
            return await r.json()
          },
          catch: (cause) => cause,
        })

        if ((res as any)?.done && (res as any)?.track) {
          createdTrack = (res as any).track
        }
      }

      const streamUrl = `${hubBase}/api/music/tracks/${createdTrack?.id || uploadID}/stream`
      outro(`Track successfully uploaded to Orbt Hub!`, { output: process.stderr })
      log.success(`Stream URL: ${streamUrl}`, { output: process.stderr })
      process.stdout.write(streamUrl + EOL)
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
