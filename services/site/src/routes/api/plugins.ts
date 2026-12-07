import type { APIEvent } from "@solidjs/start/server"
import { registry } from "~/plugins/schema"
import { adminToken, readRegistry, writeRegistry } from "~/plugins/store"

const noStore = { "Cache-Control": "no-store" }

/**
 * The maintainer API behind /plugins/admin. It is the only write path to the registry, and it takes the
 * `PLUGIN_ADMIN_TOKEN` secret as a bearer token: the person who holds that token is the only one who
 * can add, edit or remove a listing.
 */
export async function GET(event: APIEvent) {
  const denied = authorize(event.request)
  if (denied) return denied
  const { plugins, source } = await readRegistry()
  return Response.json({ plugins, source }, { headers: noStore })
}

export async function POST(event: APIEvent) {
  const denied = authorize(event.request)
  if (denied) return denied

  const body = await event.request.json().catch(() => undefined)
  const parsed = registry.safeParse(body)
  if (!parsed.success)
    return Response.json(
      { error: "invalid", message: "The registry is not valid.", issues: parsed.error.issues },
      { status: 400, headers: noStore },
    )

  const written = await writeRegistry(parsed.data.plugins).then(
    (source) => ({ ok: true as const, source }),
    (cause: unknown) => ({ ok: false as const, message: cause instanceof Error ? cause.message : String(cause) }),
  )
  if (!written.ok)
    return Response.json({ error: "write-failed", message: written.message }, { status: 500, headers: noStore })

  return Response.json({ ok: true, source: written.source }, { headers: noStore })
}

function authorize(request: Request) {
  const expected = adminToken()
  if (!expected)
    return Response.json(
      {
        error: "admin-disabled",
        message: "Set the PLUGIN_ADMIN_TOKEN secret on the site Worker to enable the maintainer page.",
      },
      { status: 503, headers: noStore },
    )

  const header = request.headers.get("authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7) : ""
  if (!same(token, expected))
    return Response.json({ error: "unauthorized", message: "That token is not valid." }, { status: 401, headers: noStore })
}

/** Compares without an early exit, so the time taken does not reveal how much of a token matched. */
function same(left: string, right: string) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return difference === 0
}
