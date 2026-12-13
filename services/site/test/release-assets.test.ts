import { describe, expect, test } from "bun:test"
import { desktopAssets, filterDesktopBuilds } from "../src/lib/download"
import releaseAssets from "../src/lib/release-assets.json"

describe("published download buttons", () => {
  test("shows a platform only when its installer is on the release", () => {
    expect(filterDesktopBuilds(["orbt-desktop-win-x64.exe"]).map((build) => build.id)).toEqual(["windows-x64-nsis"])
  })

  test("an empty release list keeps every build available", () => {
    expect(filterDesktopBuilds([])).toHaveLength(Object.keys(desktopAssets).length)
  })

  test("the generated release list only yields real build ids", () => {
    for (const build of filterDesktopBuilds(releaseAssets.assets))
      expect(releaseAssets.assets).toContain(desktopAssets[build.id])
  })
})
