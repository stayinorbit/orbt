import { describe, expect, test } from "bun:test"
import { BUG_REPORT_URL, FEEDBACK_URL, bugReportUrl } from "./feedback"

describe("bug report links", () => {
  test("point at the site's form", () => {
    expect(new URL(BUG_REPORT_URL).pathname).toBe("/bugs")
    expect(FEEDBACK_URL).toBe(BUG_REPORT_URL)
  })

  test("carry the app's version and OS so the report arrives with context", () => {
    const url = new URL(bugReportUrl({ version: "1.2.3", os: "windows", source: "error" }))
    expect(url.pathname).toBe("/bugs")
    expect(url.searchParams.get("version")).toBe("1.2.3")
    expect(url.searchParams.get("os")).toBe("windows")
    expect(url.searchParams.get("source")).toBe("error")
  })

  test("leave out context the caller does not have", () => {
    const url = new URL(bugReportUrl({}))
    expect([...url.searchParams.keys()]).toEqual([])
  })
})
