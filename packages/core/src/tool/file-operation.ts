import { Option, Schema } from "effect"

/** A file operation a model-facing tool performed, published as an activity event. */
export type FileOperation = {
  readonly file: string
  readonly kind: "create" | "write" | "edit" | "delete"
}

const InputPath = Schema.Struct({ path: Schema.String })
const decodePath = Schema.decodeUnknownOption(InputPath)
const decodeOutput = Schema.decodeUnknownOption(Schema.String)

/** Maps a successful tool call to the file operation it performed, or nothing for other tools. */
export function fileOperation(tool: string, input: unknown, output: unknown): FileOperation | undefined {
  const path = Option.getOrUndefined(decodePath(input))?.path

  if (!path) return

  if (tool === "write") {
    const created = Option.getOrUndefined(decodeOutput(output))?.startsWith("Created") ?? false

    return { file: path, kind: created ? "create" : "write" }
  }

  if (tool === "edit" || tool === "patch") return { file: path, kind: "edit" }
  if (tool === "delete") return { file: path, kind: "delete" }
}
