import { describe, expect, test } from "bun:test"
import {
  GHOST_DEBOUNCE_MS,
  createGhostTextState,
  transitionGhostText,
  type GhostTextEffect,
  type GhostTextEvent,
  type GhostTextState,
} from "./ghost-text-machine"

// Replays events through the pure machine and collects every effect it asked for, in order.
function play(state: GhostTextState, ...events: GhostTextEvent[]) {
  return events.reduce<{ state: GhostTextState; effects: readonly GhostTextEffect[] }>(
    (result, event) => {
      const next = transitionGhostText(result.state, event)

      return { state: next.state, effects: [...result.effects, ...next.effects] }
    },
    { state, effects: [] },
  )
}

describe("transitionGhostText", () => {
  test("with the setting off, typing asks for nothing", () => {
    const result = play(createGhostTextState(false), { type: "typed" })

    expect(result.state).toEqual({ status: "off", issued: 0 })
    expect(result.effects).toEqual([])
  })

  test("a keystroke debounces the same attempt it would request", () => {
    const result = play(createGhostTextState(true), { type: "typed" })

    expect(result.state).toEqual({ status: "debouncing", issued: 1, attempt: 1 })
    expect(result.effects).toEqual([
      { type: "cancel" },
      { type: "debounce", attempt: 1, delayMs: GHOST_DEBOUNCE_MS },
    ])
  })

  test("the debounce fires one request at the caret", () => {
    const result = play(createGhostTextState(true), { type: "typed" }, {
      type: "debounce.fired",
      attempt: 1,
      offset: 12,
    })

    expect(result.state).toEqual({ status: "requesting", issued: 1, attempt: 1, offset: 12 })
    expect(result.effects).toEqual([
      { type: "cancel" },
      { type: "debounce", attempt: 1, delayMs: GHOST_DEBOUNCE_MS },
      { type: "request", attempt: 1, offset: 12 },
    ])
  })

  test("typing again rejects the older attempt", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "debounce.fired", attempt: 2, offset: 18 },
    )

    expect(result.effects).toEqual([
      { type: "cancel" },
      { type: "debounce", attempt: 1, delayMs: GHOST_DEBOUNCE_MS },
      { type: "cancel" },
      { type: "debounce", attempt: 2, delayMs: GHOST_DEBOUNCE_MS },
      { type: "request", attempt: 2, offset: 18 },
    ])
  })

  test("a result for the current attempt becomes the suggestion", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "resolved", attempt: 1, text: "const x = 1" },
    )

    expect(result.state).toEqual({
      status: "ready",
      issued: 1,
      attempt: 1,
      offset: 12,
      text: "const x = 1",
    })
    expect(result.effects).toHaveLength(3)
  })

  test("a stale result is ignored", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "resolved", attempt: 0, text: "stale" },
    )

    expect(result.state).toEqual({ status: "requesting", issued: 1, attempt: 1, offset: 12 })
    expect(result.effects).toHaveLength(3)
  })

  test("an empty result returns to idle", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "resolved", attempt: 1, text: "" },
    )

    expect(result.state).toEqual({ status: "idle", issued: 1 })
  })

  test("a failure returns to idle", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "failed", attempt: 1 },
    )

    expect(result.state).toEqual({ status: "idle", issued: 1 })
  })

  test("accepting drops the suggestion and stays idle", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "resolved", attempt: 1, text: "const x = 1" },
      { type: "accepted", attempt: 1 },
    )

    expect(result.state).toEqual({ status: "idle", issued: 1 })
  })

  test("dismissing cancels the request or suggestion", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "resolved", attempt: 1, text: "const x = 1" },
      { type: "dismiss" },
    )

    expect(result.state).toEqual({ status: "idle", issued: 1 })
    expect(result.effects.at(-1)).toEqual({ type: "cancel" })
  })

  test("a manual trigger requests immediately", () => {
    const result = play(createGhostTextState(true), { type: "trigger" })

    expect(result.state).toEqual({ status: "debouncing", issued: 1, attempt: 1 })
    expect(result.effects).toEqual([
      { type: "cancel" },
      { type: "debounce", attempt: 1, delayMs: 0 },
    ])
  })

  test("with the setting off, a manual trigger asks for nothing", () => {
    const result = play(createGhostTextState(false), { type: "trigger" })

    expect(result.state).toEqual({ status: "off", issued: 0 })
    expect(result.effects).toEqual([])
  })

  test("dismissing cancels a pending request too", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "dismiss" },
    )

    expect(result.state).toEqual({ status: "idle", issued: 1 })
    expect(result.effects.at(-1)).toEqual({ type: "cancel" })
  })

  test("turning the setting off cancels and turns off", () => {
    const result = play(
      createGhostTextState(true),
      { type: "typed" },
      { type: "debounce.fired", attempt: 1, offset: 12 },
      { type: "setting.changed", enabled: false },
    )

    expect(result.state).toEqual({ status: "off", issued: 1 })
    expect(result.effects.at(-1)).toEqual({ type: "cancel" })
  })

  test("turning the setting on returns to idle", () => {
    const result = play(createGhostTextState(false), { type: "setting.changed", enabled: true })

    expect(result.state).toEqual({ status: "idle", issued: 0 })
    expect(result.effects).toEqual([])
  })
})
