import { describe, expect, test } from "bun:test"
import {
  initialInstallCliState,
  transitionInstallCli,
  type InstallCliEvent,
  type InstallCliState,
  type InstallCliTransition,
} from "./install-cli-machine"

const replay = (events: readonly InstallCliEvent[], from: InstallCliState = initialInstallCliState()) =>
  events.reduce<InstallCliTransition>(
    (result, event) => {
      const next = transitionInstallCli(result.state, event)

      return { state: next.state, commands: [...result.commands, ...next.commands] }
    },
    { state: from, commands: [] },
  )

const picked = (attempt = 1): InstallCliEvent => ({ type: "folder.picked", attempt, directory: "/Users/me/tools" })

describe("CLI install machine", () => {
  test("a second click while picking, installing or presenting starts no second installer", () => {
    const picking = transitionInstallCli(initialInstallCliState(), { type: "install.requested" })
    expect(picking.commands).toEqual([{ type: "pick-folder", attempt: 1 }])

    const again = transitionInstallCli(picking.state, { type: "install.requested" })
    expect(again.state).toBe(picking.state)
    expect(again.commands).toEqual([])

    const installing = transitionInstallCli(picking.state, picked())
    expect(installing.state).toEqual({ status: "installing", attempt: 1 })
    expect(installing.commands).toEqual([{ type: "run-install", attempt: 1, directory: "/Users/me/tools" }])
    expect(transitionInstallCli(installing.state, { type: "install.requested" }).state).toBe(installing.state)

    const presenting = transitionInstallCli(installing.state, {
      type: "install.succeeded",
      attempt: 1,
      path: "/Users/me/tools/orbt",
    })

    const outcome = { ok: true, path: "/Users/me/tools/orbt" }
    expect(presenting.state).toEqual({ status: "presenting", attempt: 1, outcome })
    expect(presenting.commands).toEqual([{ type: "show-dialog", attempt: 1, outcome }])
    expect(transitionInstallCli(presenting.state, { type: "install.requested" }).state).toBe(presenting.state)

    expect(
      replay(
        [
          { type: "dialog.dismissed", attempt: 1 },
          { type: "install.requested" },
        ],
        presenting.state,
      ),
    ).toEqual({
      state: { status: "picking", attempt: 2 },
      commands: [{ type: "pick-folder", attempt: 2 }],
    })
  })

  test("cancelling the folder picker returns to idle without installing", () => {
    const result = replay([
      { type: "install.requested" },
      { type: "folder.cancelled", attempt: 1 },
    ])

    expect(result.state).toEqual({ status: "idle", attempt: 1 })
    expect(result.commands).toEqual([{ type: "pick-folder", attempt: 1 }])
  })

  test("a failure, timeout or resolve defect shows the error dialog and then accepts a retry", () => {
    const result = replay([
      { type: "install.requested" },
      picked(),
      { type: "install.failed", attempt: 1, error: "CLI installation timed out" },
    ])

    const outcome = { ok: false, error: "CLI installation timed out" }

    expect(result.state).toEqual({ status: "presenting", attempt: 1, outcome })
    expect(result.commands).toEqual([
      { type: "pick-folder", attempt: 1 },
      { type: "run-install", attempt: 1, directory: "/Users/me/tools" },
      { type: "show-dialog", attempt: 1, outcome },
    ])
    expect(transitionInstallCli(result.state, { type: "dialog.dismissed", attempt: 1 }).state).toEqual({
      status: "idle",
      attempt: 1,
    })
  })

  test.each([
    { name: "a result while idle", events: [], stale: { type: "install.succeeded", attempt: 1, path: "/x" } },
    {
      name: "a result from an earlier attempt",
      events: [
        { type: "install.requested" },
        picked(),
        { type: "install.failed", attempt: 1, error: "e" },
        { type: "dialog.dismissed", attempt: 1 },
        { type: "install.requested" },
      ],
      stale: { type: "install.failed", attempt: 1, error: "late" },
    },
    {
      name: "a dismissal while installing",
      events: [{ type: "install.requested" }, picked()],
      stale: { type: "dialog.dismissed", attempt: 1 },
    },
    {
      name: "a second result while presenting",
      events: [{ type: "install.requested" }, picked(), { type: "install.failed", attempt: 1, error: "e" }],
      stale: { type: "install.succeeded", attempt: 1, path: "/x" },
    },
  ] satisfies { name: string; events: InstallCliEvent[]; stale: InstallCliEvent }[])("$name is ignored", (row) => {
    const state = replay(row.events).state

    expect(transitionInstallCli(state, row.stale)).toEqual({ state, commands: [] })
  })

  test.each([
    { phase: "idle", events: [] },
    { phase: "picking", events: [{ type: "install.requested" }] },
    { phase: "installing", events: [{ type: "install.requested" }, picked()] },
    {
      phase: "presenting",
      events: [{ type: "install.requested" }, picked(), { type: "install.failed", attempt: 1, error: "e" }],
    },
  ] satisfies { phase: InstallCliState["status"]; events: InstallCliEvent[] }[])(
    "disposal while $phase ignores every later event",
    (row) => {
      const start = replay(row.events).state
      expect(start.status).toBe(row.phase)

      const disposed = transitionInstallCli(start, { type: "disposed" })
      expect(disposed).toEqual({ state: { status: "disposed" }, commands: [] })

      const late: InstallCliEvent[] = [
        { type: "install.requested" },
        picked(),
        { type: "install.succeeded", attempt: 1, path: "/x" },
        { type: "dialog.dismissed", attempt: 1 },
      ]

      late.forEach((event) => expect(transitionInstallCli(disposed.state, event).state).toBe(disposed.state))
    },
  )
})
