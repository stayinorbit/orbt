import { Schema } from "effect"

const CompletionModel = Schema.Struct({
  providerID: Schema.String,
  id: Schema.String,
})

/** The editor's AI preferences. */
export const EditorPreferences = Schema.Struct({
  /** Show an AI suggestion at the caret while typing. */
  ghostText: Schema.Boolean,
  /** Model that suggests code at the caret; undefined uses the chat model. Optional so older stored preferences keep loading. */
  completionModel: Schema.optional(CompletionModel),
  /** Editor font size in pixels. Optional so older stored preferences keep loading. */
  fontSize: Schema.optional(Schema.Number),
  /** Soft-wrap long lines inside the editor. Optional so older stored preferences keep loading. */
  wordWrap: Schema.optional(Schema.Boolean),
})

export type EditorPreferences = Schema.Schema.Type<typeof EditorPreferences>

export const EDITOR_FONT_SIZE = 14

export const EDITOR_MIN_FONT_SIZE = 10

export const EDITOR_MAX_FONT_SIZE = 28

export const initialEditorPreferences: EditorPreferences = {
  ghostText: true,
  fontSize: EDITOR_FONT_SIZE,
  wordWrap: true,
}
