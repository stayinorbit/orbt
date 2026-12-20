import { Schema } from "effect"

/** The editor's AI preferences. Nothing runs until the user turns it on. */
export const EditorPreferences = Schema.Struct({
  /** Show a suggestion at the caret while typing. */
  ghostText: Schema.Boolean,
  /** Show intent suggestions (English + code) while writing. */
  intentCoding: Schema.Boolean,
  /** Master switch for the AI coding developer mode (ponytail). */
  ponytail: Schema.Boolean,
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
  ghostText: false,
  intentCoding: false,
  ponytail: false,
  fontSize: EDITOR_FONT_SIZE,
  wordWrap: true,
}
