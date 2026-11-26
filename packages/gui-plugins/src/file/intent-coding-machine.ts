/** How long typing must pause before an intent suggestion is requested. */
export const INTENT_DEBOUNCE_MS = 600

export type IntentSuggestion = {
  readonly explanation: string
  readonly code: string
  /** Separate code blocks for one answer; the code field is the fallback single block. */
  readonly sections?: readonly string[]
}

export type IntentCodingState =
  | { readonly status: "off"; readonly issued: number }
  | { readonly status: "idle"; readonly issued: number }
  | { readonly status: "debouncing"; readonly issued: number; readonly attempt: number }
  | { readonly status: "requesting"; readonly issued: number; readonly attempt: number; readonly offset: number }
  | {
      readonly status: "ready"
      readonly issued: number
      readonly attempt: number
      readonly offset: number
      readonly explanation: string
      readonly blocks: readonly string[]
    }
  | { readonly status: "chatting"; readonly issued: number; readonly attempt: number; readonly offset: number; readonly draft: string }
  | { readonly status: "answering"; readonly issued: number; readonly attempt: number; readonly offset: number; readonly draft: string }

export type IntentCodingEvent =
  | { readonly type: "setting.changed"; readonly enabled: boolean }
  | { readonly type: "typed" }
  | { readonly type: "debounce.fired"; readonly attempt: number; readonly offset: number }
  | { readonly type: "resolved"; readonly attempt: number; readonly suggestion: IntentSuggestion }
  | { readonly type: "failed"; readonly attempt: number }
  | { readonly type: "accepted"; readonly attempt: number }
  | { readonly type: "dismiss" }
  | { readonly type: "chat.open"; readonly attempt: number; readonly offset?: number }
  | { readonly type: "chat.input"; readonly text: string }
  | { readonly type: "chat.send" }
  | { readonly type: "chat.resolved"; readonly attempt: number; readonly suggestion: IntentSuggestion }
  | { readonly type: "chat.failed"; readonly attempt: number }
  | { readonly type: "block.accept"; readonly attempt: number; readonly index: number }
  | { readonly type: "block.reject"; readonly attempt: number; readonly index: number }

export type IntentCodingEffect =
  | { readonly type: "cancel" }
  | { readonly type: "debounce"; readonly attempt: number; readonly delayMs: number }
  | { readonly type: "request"; readonly attempt: number; readonly offset: number }
  | { readonly type: "chat.request"; readonly attempt: number; readonly text: string; readonly offset: number }

export type IntentCodingTransition = { readonly state: IntentCodingState; readonly effects: readonly IntentCodingEffect[] }

export function createIntentCodingState(enabled: boolean): IntentCodingState {
  return { status: enabled ? "idle" : "off", issued: 0 }
}

export function intentCodingSuggestion(state: IntentCodingState) {
  if (state.status !== "ready") return undefined

  return { explanation: state.explanation, code: state.blocks.join("\n") }
}

export function intentCodingOffset(state: IntentCodingState) {
  return state.status === "ready" || state.status === "chatting" || state.status === "requesting" ? state.offset : -1
}

/** The pending suggestion's code blocks, ready to accept or reject one by one. */
export function intentCodingBlocks(state: IntentCodingState) {
  return state.status === "ready" ? state.blocks : []
}

/** The code blocks an answer carries: sections when present, otherwise the single code field. */
function suggestionBlocks(suggestion: IntentSuggestion) {
  const sections = suggestion.sections?.filter((section) => section.trim().length > 0) ?? []

  return sections.length > 0 ? sections.map((section) => section.trim()) : suggestion.code.trim() ? [suggestion.code.trim()] : []
}

export function transitionIntentCoding(state: IntentCodingState, event: IntentCodingEvent): IntentCodingTransition {
  switch (event.type) {
    case "setting.changed": {
      if (!event.enabled) {
        if (state.status === "off") return { state, effects: [] }

        return { state: { status: "off", issued: state.issued }, effects: [{ type: "cancel" }] }
      }

      if (state.status !== "off") return { state, effects: [] }

      return { state: { status: "idle", issued: state.issued }, effects: [] }
    }

    case "typed": {
      if (state.status === "off" || state.status === "chatting" || state.status === "answering") return { state, effects: [] }
      const attempt = state.issued + 1

      return {
        state: { status: "debouncing", issued: attempt, attempt },
        effects: [{ type: "cancel" }, { type: "debounce", attempt, delayMs: INTENT_DEBOUNCE_MS }],
      }
    }

    case "debounce.fired": {
      if (state.status !== "debouncing" || state.attempt !== event.attempt) return { state, effects: [] }

      return {
        state: { status: "requesting", issued: state.issued, attempt: state.attempt, offset: event.offset },
        effects: [{ type: "request", attempt: state.attempt, offset: event.offset }],
      }
    }

    case "resolved": {
      if (state.status !== "requesting" || state.attempt !== event.attempt) return { state, effects: [] }

      return {
        state: {
          status: "ready",
          issued: state.issued,
          attempt: state.attempt,
          offset: state.offset,
          explanation: event.suggestion.explanation,
          blocks: suggestionBlocks(event.suggestion),
        },
        effects: [],
      }
    }

    case "failed": {
      if (state.status !== "requesting" || state.attempt !== event.attempt) return { state, effects: [] }

      return { state: { status: "idle", issued: state.issued }, effects: [] }
    }

    case "accepted": {
      if (state.status !== "ready" || state.attempt !== event.attempt) return { state, effects: [] }

      return { state: { status: "idle", issued: state.issued }, effects: [] }
    }

    case "dismiss": {
      if (state.status === "off" || state.status === "idle") return { state, effects: [] }

      return { state: { status: "idle", issued: state.issued }, effects: [{ type: "cancel" }] }
    }

    case "chat.open": {
      // A question can be asked at any time, not only while a typing suggestion is on screen.
      if (state.status === "idle")
        return {
          state: {
            status: "chatting",
            issued: state.issued,
            attempt: state.issued,
            offset: event.offset ?? 0,
            draft: "",
          },
          effects: [],
        }

      if (state.status !== "ready" || state.attempt !== event.attempt) return { state, effects: [] }

      return { state: { status: "chatting", issued: state.issued, attempt: state.attempt, offset: state.offset, draft: "" }, effects: [] }
    }

    case "chat.input": {
      if (state.status !== "chatting") return { state, effects: [] }

      return { state: { ...state, draft: event.text }, effects: [] }
    }

    case "chat.send": {
      if (state.status !== "chatting") return { state, effects: [] }

      const text = state.draft.trim()

      if (!text) return { state: { status: "idle", issued: state.issued }, effects: [{ type: "cancel" }] }

      return {
        state: { ...state, status: "answering", draft: text },
        effects: [{ type: "chat.request", attempt: state.attempt, text, offset: state.offset }],
      }
    }

    case "chat.resolved": {
      if (state.status !== "answering" || state.attempt !== event.attempt) return { state, effects: [] }

      return {
        state: {
          status: "ready",
          issued: state.issued,
          attempt: state.attempt,
          offset: state.offset,
          explanation: event.suggestion.explanation,
          blocks: suggestionBlocks(event.suggestion),
        },
        effects: [],
      }
    }

    case "chat.failed": {
      if (state.status !== "answering" || state.attempt !== event.attempt) return { state, effects: [] }

      return { state: { ...state, status: "chatting" }, effects: [] }
    }

    case "block.accept": {
      if (state.status !== "ready" || state.attempt !== event.attempt) return { state, effects: [] }

      if (event.index >= state.blocks.length) return { state, effects: [] }

      const blocks = state.blocks.filter((_, index) => index !== event.index)

      if (blocks.length === 0) return { state: { status: "idle", issued: state.issued }, effects: [] }

      return { state: { ...state, blocks }, effects: [] }
    }

    case "block.reject": {
      if (state.status !== "ready" || state.attempt !== event.attempt) return { state, effects: [] }

      if (event.index >= state.blocks.length) return { state, effects: [] }

      const blocks = state.blocks.filter((_, index) => index !== event.index)

      if (blocks.length === 0) return { state: { status: "idle", issued: state.issued }, effects: [] }

      return { state: { ...state, blocks }, effects: [] }
    }
  }
}
