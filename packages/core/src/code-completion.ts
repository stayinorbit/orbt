export * as CodeCompletion from "./code-completion.js"

/** A suggestion longer than this is dropped rather than shown. */
export const MAX_CHARS = 400

export const MAX_LINES = 5

const marker = "<CURSOR>"

export interface Input {
  readonly path: string
  readonly language: string
  readonly prefix: string
  readonly suffix: string
}

/** A completion prompt that asks for insertable text only. */
export function prompt(input: Input) {
  return [
    "You are an inline code completion engine inside a code editor.",
    `Continue the code exactly at ${marker}, where the developer's caret is.`,
    "Rules:",
    "- Reply with only the exact text to insert at the caret, with no explanation, no markdown and no code fences.",
    "- Do not repeat code that appears before the caret.",
    "- Match the surrounding indentation, quotes, semicolons and naming style.",
    "- Prefer the shortest sensible completion: finish the current line, or add a few lines only when clearly needed.",
    "- If no continuation is obvious, reply with nothing.",
    "",
    `File: ${input.path}`,
    `Language: ${input.language}`,
    "Code around the caret:",
    "<code>",
    `${input.prefix}${marker}${input.suffix}`,
    "</code>",
  ].join("\n")
}

/** The model's reply as insertable text, or nothing when it is not a usable completion. */
export function sanitize(raw: string) {
  let text = raw.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "")
  const fenced = /```[^\n]*\n([\s\S]*?)```/.exec(text)

  if (fenced) text = fenced[1]
  else text = text.replace(/^\s*```[^\n]*\n?/, "").replace(/\n?```\s*$/, "")

  const markerAt = text.lastIndexOf(marker)

  if (markerAt >= 0) text = text.slice(markerAt + marker.length)

  text = text.replace(/[ \t]+$/gm, "").trimEnd()

  if (!text.trim()) return ""

  if (text.length > MAX_CHARS) return ""

  if (text.split("\n").length > MAX_LINES) return ""

  return text
}
