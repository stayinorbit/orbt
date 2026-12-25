/** How long typing must pause before a suggestion is requested. */
export const GHOST_DEBOUNCE_MS = 180

/**
 * Ghost text is one suggestion at the caret while typing.
 * - `off`: the setting is off; input never asks for a suggestion.
 * - `idle`: on, waiting for the user to type.
 * - `debouncing`: typed; the timer for `attempt` runs.
 * - `requesting`: the request for `attempt` is in flight, for the caret at `offset`.
 * - `ready`: `attempt`'s suggestion is shown at `offset`.
 */
export type GhostTextState =
  | { readonly status: "off"; readonly issued: number }
  | { readonly status: "idle"; readonly issued: number }
  | { readonly status: "debouncing"; readonly issued: number; readonly attempt: number }
  | { readonly status: "requesting"; readonly issued: number; readonly attempt: number; readonly offset: number }
  | {
      readonly status: "ready"
      readonly issued: number
      readonly attempt: number
      readonly offset: number
      readonly text: string
    }

export type GhostTextEvent =
  | { readonly type: "setting.changed"; readonly enabled: boolean }
  | { readonly type: "typed" }
  /** Manual request; bypasses the typing debounce. */
  | { readonly type: "trigger" }
  | { readonly type: "debounce.fired"; readonly attempt: number; readonly offset: number }
  | { readonly type: "resolved"; readonly attempt: number; readonly text: string }
  | { readonly type: "failed"; readonly attempt: number }
  | { readonly type: "accepted"; readonly attempt: number }
  | { readonly type: "dismiss" }

export type GhostTextEffect =
  | { readonly type: "cancel" }
  | { readonly type: "debounce"; readonly attempt: number; readonly delayMs: number }
  | { readonly type: "request"; readonly attempt: number; readonly offset: number }

export type GhostTextTransition = { readonly state: GhostTextState; readonly effects: readonly GhostTextEffect[] }

export function createGhostTextState(enabled: boolean): GhostTextState {
  return { status: enabled ? "idle" : "off", issued: 0 }
}

/** The suggestion to draw, only while it is current. */
export function ghostTextSuggestion(state: GhostTextState) {
  return state.status === "ready" ? state.text : undefined
}

/** The caret offset a drawn suggestion belongs to; -1 while there is none. */
export function ghostTextOffset(state: GhostTextState) {
  return state.status === "ready" ? state.offset : -1
}

export function transitionGhostText(state: GhostTextState, event: GhostTextEvent): GhostTextTransition {
  switch (event.type) {
    case "setting.changed": {
      if (!event.enabled) {
        if (state.status === "off") return { state, effects: [] }

        return { state: { status: "off", issued: state.issued }, effects: [{ type: "cancel" }] }
      }

      if (state.status !== "off") return { state, effects: [] }

      return { state: { status: "idle", issued: state.issued }, effects: [] }
    }

    case "typed":
    case "trigger": {
      if (state.status === "off") return { state, effects: [] }

      const attempt = state.issued + 1

      return {
        state: { status: "debouncing", issued: attempt, attempt },
        // A previous suggestion and any request for it stop the moment the user types again.
        effects: [
          { type: "cancel" },
          { type: "debounce", attempt, delayMs: event.type === "trigger" ? 0 : GHOST_DEBOUNCE_MS },
        ],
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

      if (!event.text) return { state: { status: "idle", issued: state.issued }, effects: [] }

      return {
        state: {
          status: "ready",
          issued: state.issued,
          attempt: state.attempt,
          offset: state.offset,
          text: event.text,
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

      // The attempt id is not carried forward, so a result that arrives late no longer matches.
      return { state: { status: "idle", issued: state.issued }, effects: [{ type: "cancel" }] }
    }
  }
}
