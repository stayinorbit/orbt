import { Match } from "effect"

/** A file operation the intent coding agent performed, as the coding activity animates it. */
export type CodingOperationKind = "open" | "create" | "change" | "delete"

export type CodingOperation = {
  readonly path: string
  readonly kind: CodingOperationKind
}

/** An open, a write or a create is a green line; a delete is the red one. */
export function isCodingOperationSuccess(kind: CodingOperationKind) {
  return kind === "open" || kind === "create" || kind === "change"
}

/** Maps an agent file-operation event to the pill, scoped to the active session. */
export function codingActivityFromEvent(
  event: {
    readonly type: string
    readonly data?: { readonly sessionID?: string; readonly file?: string; readonly kind?: string }
  },
  sessionID: string,
): CodingOperation | undefined {
  if (event.type !== "filesystem.operation") return

  const data = event.data

  if (!data || data.sessionID !== sessionID || !data.file) return

  const kind = Match.value(data.kind).pipe(
    Match.when("delete", (): CodingOperationKind => "delete"),
    Match.when("create", (): CodingOperationKind => "create"),
    Match.orElse((): CodingOperationKind => "change"),
  )

  return { path: data.file, kind }
}
