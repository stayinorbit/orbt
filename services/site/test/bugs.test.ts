import { describe, expect, test } from "bun:test"
import { emailText, slackText } from "~/bugs/notify"
import { bug, bugInput, bugUpdate } from "~/bugs/schema"

describe("bug reports", () => {
  test("a report needs a title and enough detail to act on", () => {
    expect(bugInput.safeParse({ title: "It broke", details: "It broke when I opened a session." }).success).toBe(true)
    expect(bugInput.safeParse({ title: "", details: "It broke when I opened a session." }).success).toBe(false)
    expect(bugInput.safeParse({ title: "It broke", details: "Too short" }).success).toBe(false)
  })

  test("the app's version and OS ride along, but a report stands without them", () => {
    const minimal = bugInput.parse({ title: "It broke", details: "It broke when I opened a session." })
    expect(minimal.version).toBeUndefined()

    const fromApp = bugInput.parse({
      title: "It broke",
      details: "It broke when I opened a session.",
      version: "1.2.3",
      os: "windows",
      source: "error",
    })
    expect(fromApp.version).toBe("1.2.3")
    expect(fromApp.os).toBe("windows")
  })

  test("a stored report carries an id, a status and a creation time", () => {
    const report = bug.parse({
      id: "0d7f",
      title: "It broke",
      details: "It broke when I opened a session.",
      status: "open",
      createdAt: "2026-12-13T00:00:00.000Z",
    })
    expect(report.status).toBe("open")
    expect(report.id).toBe("0d7f")
  })

  test("the maintainer sends only a report id and its status", () => {
    expect(bugUpdate.safeParse({ id: "0d7f", status: "closed" }).success).toBe(true)
    expect(bugUpdate.safeParse({ id: "0d7f", status: "done" }).success).toBe(false)
    expect(bugUpdate.safeParse({ id: "", status: "closed" }).success).toBe(false)
  })

  test("notifications carry the title, details and version", () => {
    const report = bug.parse({
      id: "0d7f",
      title: "It broke",
      details: "It broke when I opened a session.",
      status: "open",
      createdAt: "2026-12-13T00:00:00.000Z",
      version: "2.3.0",
      os: "windows",
    })
    expect(slackText(report)).toContain("*It broke*")
    expect(slackText(report)).toContain("v2.3.0")
    expect(emailText(report)).toContain("It broke when I opened a session.")
  })
})
