import { describe, expect, test } from "bun:test"
import { ignoredPath, isText, mimeOf, safePath, slugify } from "../src/path"

describe("safePath", () => {
  test("keeps nested relative paths", () => {
    expect(safePath("src/index.ts")).toBe("src/index.ts")
    expect(safePath("a\\b\\c.ts")).toBe("a/b/c.ts")
  })

  test("drops empty segments", () => {
    expect(safePath("./src//index.ts")).toBe("src/index.ts")
  })

  test("rejects traversal and absolute paths", () => {
    expect(safePath("../secret")).toBeUndefined()
    expect(safePath("src/../../secret")).toBeUndefined()
    expect(safePath("/etc/passwd")).toBeUndefined()
    expect(safePath("")).toBeUndefined()
  })

  test("rejects windows device names and trailing dots", () => {
    expect(safePath("con.txt")).toBeUndefined()
    expect(safePath("src/name.")).toBeUndefined()
  })

  test("rejects control characters", () => {
    expect(safePath("src/a\u0000b.ts")).toBeUndefined()
  })
})

describe("slugify", () => {
  test("makes a url safe slug", () => {
    expect(slugify("Hello World")).toBe("hello-world")
    expect(slugify("  Many   spaces  ")).toBe("many-spaces")
  })

  test("falls back when nothing is left", () => {
    expect(slugify("!!!")).toBe("project")
  })
})

describe("ignoredPath", () => {
  test("skips dependencies and build output", () => {
    expect(ignoredPath("node_modules/react/index.js")).toBe(true)
    expect(ignoredPath("packages/app/node_modules/x/y.js")).toBe(true)
    expect(ignoredPath("dist/index.js")).toBe(true)
    expect(ignoredPath(".git/config")).toBe(true)
    expect(ignoredPath(".next/server/page.js")).toBe(true)
  })

  test("skips dotenv files but keeps the example", () => {
    expect(ignoredPath(".env")).toBe(true)
    expect(ignoredPath("apps/site/.env.local")).toBe(true)
    expect(ignoredPath("apps/site/.env.example")).toBe(false)
  })

  test("keeps ordinary source paths", () => {
    expect(ignoredPath("src/index.ts")).toBe(false)
    expect(ignoredPath("src/distribution.ts")).toBe(false)
    expect(ignoredPath("docs/build.md")).toBe(false)
  })
})

describe("file types", () => {
  test("detects text files", () => {
    expect(isText("README.md")).toBe(true)
    expect(isText("src/main.ts")).toBe(true)
    expect(isText("logo.png")).toBe(false)
  })

  test("maps known mime types", () => {
    expect(mimeOf("logo.png")).toBe("image/png")
    expect(mimeOf("src/main.ts")).toBe("text/plain")
    expect(mimeOf("archive.bin")).toBe("application/octet-stream")
  })
})
