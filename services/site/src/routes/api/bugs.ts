import type { APIEvent } from "@solidjs/start/server"
import { bugInput, bugUpdate } from "~/bugs/schema"
import { notifyNewBug } from "~/bugs/notify"
import { bugsAdminToken, createBug, listBugs, removeBug, setBugStatus } from "~/bugs/store"

const noStore = { "Cache-Control": "no-store" }

/**
 * Bug reports. Anyone may POST one; reading, closing and deleting them takes the
 * `BUGS_ADMIN_TOKEN` secret as a bearer token, which is what /bugs/admin asks for.
 */
export async function POST(event: APIEvent) {
  if (Number(event.request.headers.get("content-length") ?? 0) > 64_000)
    return Response.json({ error: "too-large", message: "That report is too long." }, { status: 413, headers: noStore })

  const body = await event.request.json().catch(() => undefined)
  const parsed = bugInput.safeParse(body)
  if (!parsed.success)
    return Response.json(
      {
        error: "invalid",
        message: "Add a title and describe what went wrong.",
        issues: parsed.error.issues,
      },
      { status: 400, headers: noStore },
    )

  const created = await createBug(parsed.data).then(
    (result) => ({ ok: true as const, result }),
    (cause: unknown) => ({ ok: false as const, cause }),
  )
  if (!created.ok) return failed(created.cause)

  await notifyNewBug(created.result.bug)

  return Response.json({ ok: true, id: created.result.bug.id }, { status: 201, headers: noStore })
}

export async function GET(event: APIEvent) {
  const denied = authorize(event.request)
  if (denied) return denied

  const listed = await listBugs().then(
    (result) => ({ ok: true as const, result }),
    (cause: unknown) => ({ ok: false as const, cause }),
  )
  if (!listed.ok) return failed(listed.cause)

  return Response.json(listed.result, { headers: noStore })
}

export async function PATCH(event: APIEvent) {
  const denied = authorize(event.request)
  if (denied) return denied

  const body = await event.request.json().catch(() => undefined)
  const parsed = bugUpdate.safeParse(body)
  if (!parsed.success)
    return Response.json({ error: "invalid", message: "Choose a report and a status." }, { status: 400, headers: noStore })

  const updated = await setBugStatus(parsed.data.id, parsed.data.status).then(
    (result) => ({ ok: true as const, result }),
    (cause: unknown) => ({ ok: false as const, cause }),
  )
  if (!updated.ok) return failed(updated.cause)
  if (!updated.result.changed)
    return Response.json({ error: "not-found", message: "That report is gone." }, { status: 404, headers: noStore })

  return Response.json({ ok: true, source: updated.result.source }, { headers: noStore })
}

export async function DELETE(event: APIEvent) {
  const denied = authorize(event.request)
  if (denied) return denied

  const id = new URL(event.request.url).searchParams.get("id") ?? ""
  if (!id) return Response.json({ error: "invalid", message: "Name the report to delete." }, { status: 400, headers: noStore })

  const removed = await removeBug(id).then(
    (result) => ({ ok: true as const, result }),
    (cause: unknown) => ({ ok: false as const, cause }),
  )
  if (!removed.ok) return failed(removed.cause)
  if (!removed.result.removed)
    return Response.json({ error: "not-found", message: "That report is gone." }, { status: 404, headers: noStore })

  return Response.json({ ok: true, source: removed.result.source }, { headers: noStore })
}

function authorize(request: Request) {
  const expected = bugsAdminToken()
  if (!expected)
    return Response.json(
      {
        error: "admin-disabled",
        message: "Set the BUGS_ADMIN_TOKEN secret on the site Worker to read reports.",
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

function failed(cause: unknown) {
  return Response.json(
    {
      error: "store-unavailable",
      message: `The report could not be saved. ${cause instanceof Error ? cause.message : String(cause)}`,
    },
    { status: 503, headers: noStore },
  )
}
