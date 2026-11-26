import { describe, expect, test } from "bun:test"
import { bearer, hashToken, newToken } from "../src/auth"

describe("API tokens", () => {
  test("looks like a password and stores only a hash", () => {
    const token = newToken()
    expect(token.token.startsWith("orbt_")).toBe(true)
    expect(token.prefix).toBe(token.token.slice(0, 12))
    expect(token.hash).toBe(hashToken(token.token))
    expect(token.hash).toMatch(/^[a-f0-9]{64}$/)
    expect(token.hash).not.toContain(token.token)
  })

  test("never repeats", () => {
    expect(newToken().token).not.toBe(newToken().token)
  })
})

describe("bearer", () => {
  test("reads the orbt scheme", () => {
    expect(bearer("Bearer orbt_abc")).toBe("orbt_abc")
  })

  test("ignores other schemes and bare handles", () => {
    expect(bearer("Bearer nik")).toBeUndefined()
    expect(bearer("Basic orbt_abc")).toBeUndefined()
    expect(bearer(null)).toBeUndefined()
  })
})
