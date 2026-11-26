import { expect, test } from "bun:test"
import { sameFilePath } from "./path-match"

test("matches a Windows event path against a tab path", () => {
  expect(sameFilePath("src\\components\\BannerSlider.tsx", "src/components/BannerSlider.tsx")).toBe(true)
})

test("matches a POSIX path and ignores case on Windows", () => {
  expect(sameFilePath("src/App.tsx", "SRC/App.tsx")).toBe(true)
})

test("does not match a different file", () => {
  expect(sameFilePath("src/App.tsx", "src/App.test.tsx")).toBe(false)
})
