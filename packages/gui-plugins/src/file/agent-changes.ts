import { Schema } from "effect"
import { contentDiff } from "./editor-diff"

/** An agent file operation, shown as a pulsing status above the composer. */
export const AgentActivity = Schema.Struct({
  path: Schema.String,
  kind: Schema.Literals(["open", "create", "change", "delete"]),
})

export type AgentActivity = Schema.Schema.Type<typeof AgentActivity>

/** One file the agent changed while the review is pending. */
export const AgentFileChange = Schema.Struct({
  path: Schema.String,
  before: Schema.String,
  after: Schema.String,
  added: Schema.Number,
  removed: Schema.Number,
  created: Schema.optional(Schema.Boolean),
  permissionRequestID: Schema.optional(Schema.String),
})

export type AgentFileChange = Schema.Schema.Type<typeof AgentFileChange>

export const AgentChanges = Schema.Struct({
  files: Schema.Array(AgentFileChange),
  activity: Schema.optional(AgentActivity),
})

export type AgentChanges = Schema.Schema.Type<typeof AgentChanges>

export const initialAgentChanges: AgentChanges = { files: [] }

type MutableActivity = {
  path: string
  kind: "open" | "create" | "change" | "delete"
}

type MutableFile = {
  path: string
  before: string
  after: string
  added: number
  removed: number
  created?: boolean
}

type MutableChanges = {
  files: MutableFile[]
  activity?: MutableActivity
}

export type ChangeStore = {
  readonly value: AgentChanges | undefined
  update(mutate: (draft: MutableChanges) => void): void
}

export function upsertChange(store: ChangeStore, change: AgentFileChange) {
  store.update((draft) => {
    const index = draft.files.findIndex((file) => file.path === change.path)
    const diff = contentDiff(change.before, change.after)
    const next: MutableFile = { ...change, added: diff.added, removed: diff.removed }

    // A file whose before/after match has no review left, so the list holds only pending files.
    if (next.before === next.after) {
      draft.files = draft.files.filter((file) => file.path !== change.path)

      return
    }

    if (index === -1) {
      // The first insert remembers whether the file was absent before the agent wrote it.
      next.created = change.created ?? false
      draft.files.push(next)
    } else {
      const existing = draft.files[index]
      draft.files[index] = { ...next, created: existing.created || next.created }
    }
  })
}

export function removeChange(store: ChangeStore, path: string, expectedAfter?: string) {
  store.update((draft) => {
    const index = draft.files.findIndex((file) => file.path === path)

    if (index === -1) return

    if (expectedAfter !== undefined && draft.files[index].after !== expectedAfter) return

    draft.files = draft.files.filter((file) => file.path !== path)
  })
}

export function setActivity(store: ChangeStore, activity: AgentActivity | undefined) {
  store.update((draft) => {
    draft.activity = activity
  })
}

export function clearFiles(store: ChangeStore) {
  store.update((draft) => {
    draft.files = []
  })
}
