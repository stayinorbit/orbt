import { Schema } from "effect"

/** The editor's AI preferences. Nothing runs until the user turns it on. */
export const EditorPreferences = Schema.Struct({
  /** Show a suggestion at the caret while typing. */
  ghostText: Schema.Boolean,
  /** Show intent suggestions (English + code) while writing. */
  intentCoding: Schema.Boolean,
  /** Master switch for the AI coding developer mode (ponytail). */
  ponytail: Schema.Boolean,
})

export type EditorPreferences = Schema.Schema.Type<typeof EditorPreferences>

export const initialEditorPreferences: EditorPreferences = { ghostText: false, intentCoding: false, ponytail: false }
