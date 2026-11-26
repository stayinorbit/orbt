import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto"

export const sessionCookie = "orbt_console"

export function sign(value: string, secret: string): string {
  const mac = createHmac("sha256", secret).update(value).digest("base64url")
  return `${value}.${mac}`
}

export function unsign(value: string, secret: string): string | undefined {
  const index = value.lastIndexOf(".")
  if (index <= 0) return
  const payload = value.slice(0, index)
  const expected = createHmac("sha256", secret).update(payload).digest("base64url")
  const actual = value.slice(index + 1)
  if (expected.length !== actual.length) return
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) return
  return payload
}

function decodeValue(value: string): string {
  return new URLSearchParams(`v=${value}`).get("v") ?? value
}

export function parseCookies(header: string | null): Record<string, string> {
  if (!header) return {}
  const cookies: Record<string, string> = {}
  for (const entry of header.split(";")) {
    const index = entry.indexOf("=")
    if (index === -1) continue
    const name = entry.slice(0, index).trim()
    if (!name) continue
    cookies[name] = decodeValue(entry.slice(index + 1).trim())
  }
  return cookies
}

export function serializeCookie(
  name: string,
  value: string,
  maxAge: number,
  path = "/",
  secure = false,
): string {
  const flags = ["HttpOnly", "SameSite=Lax", `Path=${path}`, `Max-Age=${maxAge}`]
  if (secure) flags.push("Secure")
  return `${name}=${encodeURIComponent(value)}; ${flags.join("; ")}`
}

/** A signed session payload with the time it was issued, so sessions can expire. */
export function sessionValue(memberID: string): string {
  return `${memberID}:${Date.now()}`
}

export function sessionMemberID(payload: string, maxAge: number): string | undefined {
  const index = payload.lastIndexOf(":")
  if (index <= 0) return
  const issued = Number(payload.slice(index + 1))
  if (!Number.isFinite(issued) || issued <= 0) return
  if (Date.now() - issued > maxAge) return
  return payload.slice(0, index)
}

export function newID(): string {
  return randomUUID()
}

/**
 * An API token: `orbt_c_` plus 24 random bytes. Only its SHA-256 hash is stored, so the
 * token reads like a password and cannot be recovered from the database.
 */
export function newToken(): { token: string; hash: string; prefix: string } {
  const token = `orbt_c_${randomBytes(24).toString("base64url")}`
  return { token, hash: hashToken(token), prefix: token.slice(0, 14) }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/** Reads `Authorization: Bearer orbt_c_…` without accepting other schemes. */
export function bearer(header: string | null): string | undefined {
  if (!header?.startsWith("Bearer ")) return
  const token = header.slice("Bearer ".length).trim()
  return token.startsWith("orbt_c_") ? token : undefined
}

const handlePattern = /^[a-z0-9][a-z0-9-]{1,29}$/

export function validHandle(value: string): boolean {
  return handlePattern.test(value)
}

const slugPattern = /^[a-z0-9][a-z0-9-]{1,39}$/

export function validSlug(value: string): boolean {
  return slugPattern.test(value)
}

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "")
  return slug.length >= 2 ? slug : `org-${slug || "workspace"}`.slice(0, 40)
}
