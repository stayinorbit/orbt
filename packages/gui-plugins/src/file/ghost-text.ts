/** How much of the file around the caret one completion request carries. */
export const GHOST_PREFIX_CHARS = 1_500

export const GHOST_SUFFIX_CHARS = 500

/** How long one completion request may run before it is abandoned. */
export const GHOST_TIMEOUT_MS = 8_000

export type GhostRequest = {
  readonly path: string
  readonly language: string
  readonly prefix: string
  readonly suffix: string
}

/** One piece of the highlighted text, optionally the drawn suggestion. */
export type GhostSegment = { readonly text: string; readonly style?: string; readonly ghost?: boolean }

/** The code around the caret, capped so one request stays small. */
export function ghostRequest(text: string, offset: number, path: string, language: string): GhostRequest {
  return {
    path,
    language,
    prefix: text.slice(Math.max(0, offset - GHOST_PREFIX_CHARS), offset),
    suffix: text.slice(offset, offset + GHOST_SUFFIX_CHARS),
  }
}

/** The model a completion request names: the chosen completion model, else the chat model without its variant. */
export function ghostModel(
  chosen: { readonly providerID: string; readonly id: string } | undefined,
  chat: { readonly providerID: string; readonly modelID: string } | undefined,
) {
  if (chosen) return chosen

  return chat ? { providerID: chat.providerID, id: chat.modelID } : undefined
}

/** Tokens with the suggestion inserted at `offset`, so the existing highlight layer draws it. */
export function withGhost(tokens: readonly GhostSegment[], offset: number, ghost: string): readonly GhostSegment[] {
  if (!ghost) return tokens

  const segments: GhostSegment[] = []
  let consumed = 0
  let inserted = false

  for (const token of tokens) {
    const end = consumed + token.text.length

    if (inserted || offset < consumed || offset > end) {
      segments.push(token)
      consumed = end

      continue
    }

    // The caret can fall inside one token, so the suggestion splits it.
    const at = offset - consumed

    if (at > 0) segments.push({ text: token.text.slice(0, at), style: token.style })

    segments.push({ text: ghost, style: token.style, ghost: true })

    if (at < token.text.length) segments.push({ text: token.text.slice(at), style: token.style })

    inserted = true
    consumed = end
  }

  if (!inserted) segments.push({ text: ghost, ghost: true })

  return segments
}

/**
 * Reuses the spans before and after an edit, so a keyed list only repaints what actually changed. Retokenizing builds a
 * new object for every span, so comparing the objects themselves would repaint the whole file on every keystroke.
 */
export function reuseSegments(previous: readonly GhostSegment[], next: readonly GhostSegment[]): GhostSegment[] {
  const same = (segment: GhostSegment, before: GhostSegment) =>
    segment.text === before.text && segment.style === before.style && !!segment.ghost === !!before.ghost

  let start = 0

  while (start < previous.length && start < next.length && same(next[start], previous[start])) start++

  let end = 0

  while (
    end < previous.length - start &&
    end < next.length - start &&
    same(next[next.length - 1 - end], previous[previous.length - 1 - end])
  )
    end++

  // The spans after the edit sit at a different index in the new list, so their previous object is shifted too.
  const shift = next.length - previous.length

  return next.map((segment, index) => {
    if (index < start) return previous[index]

    return index >= next.length - end ? previous[index - shift] : segment
  })
}
