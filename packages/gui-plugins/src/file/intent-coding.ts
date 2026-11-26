export const INTENT_PREFIX_CHARS = 1_500

export const INTENT_SUFFIX_CHARS = 500

export const INTENT_MAX_CHARS = 400

export type IntentRequest = {
  readonly path: string
  readonly language: string
  readonly prefix: string
  readonly suffix: string
}

export function intentRequest(text: string, offset: number, path: string, language: string): IntentRequest {
  return {
    path,
    language,
    prefix: text.slice(Math.max(0, offset - INTENT_PREFIX_CHARS), offset),
    suffix: text.slice(offset, offset + INTENT_SUFFIX_CHARS),
  }
}

export function intentPrompt(input: IntentRequest) {
  return [
    "You are an intent-coding assistant. The developer is writing code and may need help.",
    "At <CURSOR>, either suggest the next code OR explain in plain English what to do next, or both.",
    "Reply as JSON: {\"explanation\": \"...\", \"code\": \"...\", \"sections\": [\"...\"]}. Keep explanation under 2 sentences and code under 4 lines per block.",
    "Use the \"code\" field for a single block and the \"sections\" array for several separate code blocks. If nothing sensible, reply with {\"explanation\": \"\", \"code\": \"\"}.",
    "",
    `File: ${input.path}`,
    `Language: ${input.language}`,
    "```",
    `${input.prefix}<CURSOR>${input.suffix}`,
    "```",
  ].join("\n")
}

export function chatPrompt(input: IntentRequest, question: string) {
  return [
    "You are an intent-coding assistant working inside an open file.",
    "Answer the developer's request with code that fits at <CURSOR> in the snippet below.",
    "Reply as JSON: {\"explanation\": \"...\", \"code\": \"...\", \"sections\": [\"...\"]}. Keep explanation under 2 sentences and code under 4 lines per block.",
    `Developer request: ${question}`,
    "",
    `File: ${input.path}`,
    `Language: ${input.language}`,
    "```",
    `${input.prefix}<CURSOR>${input.suffix}`,
    "```",
  ].join("\n")
}

import type { IntentSuggestion } from "./intent-coding-machine"

export function sanitizeIntent(raw: string): IntentSuggestion {
  const trimmed = raw.trim()

  try {
    // SAFETY: JSON.parse returns unknown; the shape is validated by the ?? fallbacks below.
    const parsed = JSON.parse(trimmed) as { explanation?: string; code?: string; sections?: string[] }

    const sections = Array.isArray(parsed.sections) ? parsed.sections : undefined

    return {
      explanation: (parsed.explanation ?? "").trim(),
      code: (parsed.code ?? "").trim(),
      sections,
    }
  } catch {
    return { explanation: "", code: "" }
  }
}
