export type Draft = { readonly text: string; readonly saved: string }

/** Disk content wins unless the user has unsaved edits. */
export function editorText(draft: Draft | undefined, disk: string): string {
  return draft && draft.text !== draft.saved ? draft.text : disk
}

/** The baseline a new edit starts from, so a stale clean draft cannot overwrite an agent write. */
export function editBaseline(draft: Draft | undefined, disk: string): string {
  return draft && draft.text !== draft.saved ? draft.saved : disk
}
