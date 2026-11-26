import { expect, test } from "bun:test"
import { parseCookies, serializeCookie, sign, unsign, validHandle } from "../src/auth"

test("signed values round trip and reject another secret", () => {
  const value = sign("abc", "secret")
  expect(unsign(value, "secret")).toBe("abc")
  expect(unsign(value, "other")).toBeUndefined()
})

test("tampered payloads are rejected", () => {
  const value = sign("abc", "secret")
  expect(unsign("abd" + value.slice(3), "secret")).toBeUndefined()
  expect(unsign("no-dot", "secret")).toBeUndefined()
})

test("parses and decodes cookies", () => {
  expect(parseCookies("a=1; b=hello%20there")).toEqual({ a: "1", b: "hello there" })
  expect(parseCookies(null)).toEqual({})
  expect(parseCookies("broken")).toEqual({})
})

test("session cookie is http-only and lax", () => {
  const cookie = serializeCookie("orbt_hub", "value", 60)
  expect(cookie).toContain("HttpOnly")
  expect(cookie).toContain("SameSite=Lax")
  expect(cookie).toContain("Max-Age=60")
})

test("validates handles", () => {
  expect(validHandle("nik")).toBe(true)
  expect(validHandle("nik-2")).toBe(true)
  expect(validHandle("a")).toBe(false)
  expect(validHandle("NIK")).toBe(false)
  expect(validHandle("nik_2")).toBe(false)
  expect(validHandle("-nik")).toBe(false)
})
