import { createHash } from "node:crypto"
import path from "node:path"
import {
  bearer,
  hashToken,
  newID,
  newToken,
  parseCookies,
  serializeCookie,
  sessionCookie,
  sessionMemberID,
  sessionValue,
  sign,
  slugify,
  unsign,
  validHandle,
  validSlug,
} from "./auth"
import { config } from "./config"
import type { Member, UsageInput } from "./db"
import {
  addAudit,
  addCredit,
  applyRecurringGrants,
  createMember,
  createOrg,
  createRule,
  createToken,
  creditBalance,
  deductCredits,
  deleteCredit,
  deleteRule,
  deleteToken,
  evaluateRules,
  findMemberByHandle,
  findMemberForLogin,
  findToken,
  getMember,
  getOrg,
  getReload,
  listAudit,
  listCredits,
  listMembers,
  listOrgs,
  listReloads,
  listRules,
  listTokens,
  maybeReload,
  memberSpend,
  openDatabase,
  orgCount,
  ownerCount,
  overview,
  recordUsage,
  setMemberCap,
  setMemberRole,
  setReload,
  toggleRule,
  touchToken,
  updateOrg,
  usageByDay,
  usageByMember,
  usageByModel,
  usageMemberTotals,
  usageRecent,
  usageTotals,
} from "./db"
import { dayKey, escapeHtml, money, parseUSD, toMicros } from "./format"
import { hashPassword, passwordProblem, verifyPassword } from "./passwords"
import {
  copyScript,
  creditsPage,
  errorPage,
  loginPage,
  membersPage,
  notFoundPage,
  overviewPage,
  rulesPage,
  setBase,
  settingsPage,
  setupPage,
  tokensPage,
  usagePage,
} from "./views"

const db = openDatabase(path.join(config.data, "console.db"))
setBase(config.base)

/** A rejection caused by the request itself, shown to the user as a 400 page. */
class Reject extends Error {}

function reject(message: string): never {
  throw new Reject(message)
}

const sessionAge = 1000 * 60 * 60 * 24 * 7
const attempts = new Map<string, { count: number; reset: number }>()

function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const entry = attempts.get(key)
  if (!entry || entry.reset <= now) {
    if (attempts.size > 5_000) {
      for (const [name, value] of attempts) if (value.reset <= now) attempts.delete(name)
    }
    attempts.set(key, { count: 1, reset: now + windowMs })
    return true
  }
  if (entry.count >= limit) return false
  entry.count += 1
  return true
}

function client(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
}

function viewer(req: Request): Member | null {
  const raw = parseCookies(req.headers.get("cookie"))[sessionCookie]
  const payload = raw ? unsign(raw, config.secret) : undefined
  const cookieID = payload ? sessionMemberID(payload, sessionAge) : undefined
  if (cookieID) {
    const member = getMember(db, cookieID)
    if (member) return member
  }

  const token = bearer(req.headers.get("authorization"))
  if (!token) return null
  const record = findToken(db, hashToken(token))
  if (!record) return null
  touchToken(db, record.id, record.timeUsed)
  return getMember(db, record.memberID)
}

function canManage(member: Member): boolean {
  return member.role === "owner" || member.role === "admin"
}

function isSecure(req: Request): boolean {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
  return forwarded === "https" || new URL(req.url).protocol === "https:"
}

function session(req: Request, member: Member): Response {
  const response = go("/")
  response.headers.append(
    "set-cookie",
    serializeCookie(
      sessionCookie,
      sign(sessionValue(member.id), config.secret),
      Math.floor(sessionAge / 1000),
      config.base || "/",
      isSecure(req),
    ),
  )
  return response
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } })
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  })
}

function go(location: string, status = 303): Response {
  return new Response(null, { status, headers: { location: `${config.base}${location}` } })
}

/** The request path without its mount prefix, so routes stay the same under /console. */
function pathOf(url: URL): string {
  const requestPath = url.pathname
  if (!config.base) return requestPath
  if (requestPath === config.base) return "/"
  return requestPath.startsWith(`${config.base}/`) ? requestPath.slice(config.base.length) : requestPath
}

function notFound(member: Member | null): Response {
  return html(notFoundPage(), 404)
}

function sameOrigin(req: Request, url: URL): boolean {
  const origin = req.headers.get("origin")
  if (origin) return origin === url.origin
  const referer = req.headers.get("referer")
  if (referer) {
    try {
      return new URL(referer).origin === url.origin
    } catch {
      return false
    }
  }
  // Token clients have no browser origin; browser form posts always carry one.
  return req.headers.has("authorization")
}

function secure(response: Response): Response {
  response.headers.set("x-content-type-options", "nosniff")
  response.headers.set("x-frame-options", "DENY")
  response.headers.set("referrer-policy", "same-origin")
  response.headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  )
  if (response.headers.get("content-type")?.startsWith("text/html")) {
    response.headers.set("cache-control", "no-store")
  }
  return response
}

function text(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === "string" ? value.trim() : ""
}

function param(url: URL, name: string): string {
  return (url.searchParams.get(name) ?? "").trim()
}

function rangeDays(url: URL): number {
  const raw = Number(param(url, "days"))
  if (!Number.isFinite(raw)) return 30
  return Math.min(365, Math.max(1, Math.round(raw)))
}

function orgOf(member: Member) {
  return getOrg(db, member.orgID)!
}

/* API ingestion ---------------------------------------------------------- */

const dayPattern = /^\d{4}-\d{2}-\d{2}$/

const number = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : fallback

const string = (value: unknown, max = 200): string | undefined => {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : undefined
}

type Batch = {
  source: string
  device: string | null
  member: string | null
  projectID: string | null
  entries: UsageInput[]
}

function parseBatch(input: unknown, orgID: string, member: string | null): Batch {
  if (typeof input !== "object" || input === null) reject("Expected a JSON object body.")
  const body = input as Record<string, unknown>
  const entries = body.entries
  if (!Array.isArray(entries)) reject("Expected `entries` to be an array.")
  if (entries.length === 0) reject("Expected at least one usage entry.")
  if (entries.length > config.limits.entries) reject(`Up to ${config.limits.entries} entries per sync.`)

  const source = string(body.source, 20) ?? "cli"
  const device = string(body.device, 120) ?? null
  const bodyProject = string(body.projectID, 120) ?? null
  const parsed = entries.flatMap((entry) => {
    const value = parseEntry(entry, { orgID, source, device, member, projectID: bodyProject })
    return value ? [value] : []
  })
  if (parsed.length === 0) reject("No entry had a provider and model.")
  return { source, device, member, projectID: bodyProject, entries: parsed }
}

function parseEntry(
  input: unknown,
  defaults: { orgID: string; source: string; device: string | null; member: string | null; projectID: string | null },
): UsageInput | undefined {
  if (typeof input !== "object" || input === null) return undefined
  const entry = input as Record<string, unknown>
  const providerID = string(entry.providerID, 120)
  const modelID = string(entry.modelID, 200)
  if (!providerID || !modelID) return undefined

  const time = number(entry.time, Date.now()) || Date.now()
  const requestedDay = string(entry.day, 10)
  const day = requestedDay && dayPattern.test(requestedDay) ? requestedDay : dayKey(time)
  const member = defaults.member
  const projectID = string(entry.projectID, 120) ?? defaults.projectID
  const variant = string(entry.variant, 60) ?? null
  const source = string(entry.source, 20) ?? defaults.source
  const device = string(entry.device, 120) ?? defaults.device
  const costMicros =
    typeof entry.costMicros === "number" ? Math.round(number(entry.costMicros)) : toMicros(number(entry.cost))
  const eventID =
    string(entry.eventID, 160) ??
    createHash("sha256")
      .update(
        [defaults.orgID, source, member ?? "", projectID ?? "", day, providerID, modelID, variant ?? ""].join("\u0000"),
      )
      .digest("hex")

  return {
    eventID,
    orgID: defaults.orgID,
    member,
    projectID,
    sessionID: string(entry.sessionID, 160) ?? null,
    providerID,
    modelID,
    variant,
    calls: Math.round(number(entry.calls)),
    input: Math.round(number(entry.input)),
    output: Math.round(number(entry.output)),
    reasoning: Math.round(number(entry.reasoning)),
    cacheRead: Math.round(number(entry.cacheRead)),
    cacheWrite: Math.round(number(entry.cacheWrite)),
    costMicros,
    source,
    device,
    day,
    time: Math.round(time),
  }
}

function ingest(orgID: string, batch: Batch) {
  const result = db.transaction(() => {
    let created = 0
    let updated = 0
    let deltaMicros = 0
    for (const entry of batch.entries) {
      const existing = db
        .query(`select cost_micros as costMicros from console_usage where event_id = ?`)
        .get(entry.eventID) as { costMicros: number } | null
      const inserted = recordUsage(db, entry)
      if (inserted) created += 1
      else updated += 1
      deltaMicros += entry.costMicros - (existing?.costMicros ?? 0)
    }
    // Credit draw-down is monotonic. A corrected sync that lowers a day's cost updates the
    // ledger but does not claw credits back, because the original purchase is not a lot.
    if (deltaMicros > 0) deductCredits(db, orgID, deltaMicros)
    return { created, updated, deltaMicros }
  })()

  applyRecurringGrants(db, orgID)
  const reloaded = maybeReload(db, orgID)
  const now = Date.now()
  const today = dayKey(now)
  const month = dayKey(now - 29 * 86_400_000)
  const caps = evaluateRules(db, orgID, now)
  return {
    created: result.created,
    updated: result.updated,
    reloaded,
    balance: creditBalance(db, orgID),
    spend: {
      today: usageTotals(db, orgID, today, today).costMicros,
      month: usageTotals(db, orgID, month, today).costMicros,
    },
    caps,
  }
}

function limitsPayload(orgID: string) {
  const org = getOrg(db, orgID)!
  const now = Date.now()
  const today = dayKey(now)
  const month = dayKey(now - 29 * 86_400_000)
  const caps = evaluateRules(db, orgID, now)
  return {
    ok: true,
    org: { slug: org.slug, name: org.name, plan: org.plan },
    balance: creditBalance(db, orgID),
    spend: {
      today: usageTotals(db, orgID, today, today).costMicros,
      month: usageTotals(db, orgID, month, today).costMicros,
    },
    caps,
    blocked: caps.filter((cap) => cap.exceeded),
  }
}

async function api(req: Request, url: URL, segments: string[], method: string): Promise<Response> {
  if (segments[1] !== "v1") return json({ error: "not_found" }, 404)
  const record = findToken(db, hashToken(bearer(req.headers.get("authorization")) ?? ""))
  if (!record) return json({ error: "unauthorized", message: "Missing or invalid token." }, 401)
  touchToken(db, record.id, record.timeUsed)
  const org = getOrg(db, record.orgID)
  if (!org) return json({ error: "not_found", message: "Workspace no longer exists." }, 404)

  const route = segments.slice(2)

  if (route[0] === "health") return json({ ok: true, org: org.slug })

  if (route[0] === "limits" && method === "GET") return json(limitsPayload(org.id))

  if (route[0] === "usage" && route[1] === "summary" && method === "GET") {
    const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days") ?? 30) || 30))
    const to = dayKey(Date.now())
    const from = dayKey(Date.now() - (days - 1) * 86_400_000)
    return json({
      ok: true,
      org: { slug: org.slug, name: org.name },
      range: { from, to },
      totals: usageTotals(db, org.id, from, to),
      days: usageByDay(db, org.id, from, to),
      models: usageByModel(db, org.id, from, to, 50),
      members: usageByMember(db, org.id, from, to, 50),
    })
  }

  if (route[0] === "usage" && method === "POST") {
    if (record.kind !== "ingest" && record.kind !== "admin")
      return json({ error: "forbidden", message: "This token cannot ingest usage." }, 403)
    if (!allow(`ingest:${record.id}`, 240, 60_000))
      return json({ error: "rate_limited", message: "Too many syncs; try again shortly." }, 429)
    const body = await req.json().catch(() => reject("Expected JSON."))
    // Attribution comes from the token's owner, not from the payload, so a member token
    // cannot spend against someone else's cap.
    const owner = getMember(db, record.memberID)
    const batch = parseBatch(body, org.id, owner?.handle ?? null)
    const outcome = ingest(org.id, batch)
    return json({
      ok: true,
      org: { slug: org.slug, name: org.name },
      accepted: batch.entries.length,
      created: outcome.created,
      updated: outcome.updated,
      reloadedMicros: outcome.reloaded,
      balance: outcome.balance,
      spend: outcome.spend,
      caps: outcome.caps,
      blocked: outcome.caps.filter((cap) => cap.exceeded),
    })
  }

  return json({ error: "not_found" }, 404)
}

/* Pages ------------------------------------------------------------------ */

function requireSession(req: Request): Member | Response {
  if (orgCount(db) === 0) return go("/setup")
  const member = viewer(req)
  if (!member) return go("/login")
  return member
}

function landing(member: Member): Response {
  const org = orgOf(member)
  return html(overviewPage({ member, org, data: overview(db, org.id), rangeDays: 30 }))
}

function showMembers(member: Member, url: URL): Response {
  const org = orgOf(member)
  const members = listMembers(db, org.id)
  const monthFrom = dayKey(Date.now() - 29 * 86_400_000)
  const monthTo = dayKey(Date.now())
  const spend = new Map(
    members.map((row) => {
      const lifetime = usageMemberTotals(db, org.id, row.handle)
      const month = memberSpend(db, org.id, row.handle, monthFrom, monthTo)
      return [row.handle, { lifetime: lifetime.costMicros, month: month.costMicros, calls: month.calls }]
    }),
  )
  return html(
    membersPage({
      member,
      org,
      members,
      spend,
      canManage: canManage(member),
      banner: param(url, "error") ? errorNotice(param(url, "error")) : undefined,
    }),
  )
}

function errorNotice(code: string): string {
  if (code === "last-owner") return `<div class="notice error">A workspace needs at least one owner. Promote another member first.</div>`
  if (code === "handle") return `<div class="notice error">That handle is taken or invalid. Use 2–30 lowercase letters, digits or hyphens.</div>`
  if (code === "password") return `<div class="notice error">Use a password of at least 8 characters.</div>`
  if (code === "member") return `<div class="notice error">That member no longer exists.</div>`
  return `<div class="notice error">${escapeHtml(code.replaceAll("-", " "))}</div>`
}

function showUsage(member: Member, url: URL): Response {
  const org = orgOf(member)
  const days = rangeDays(url)
  const toDay = dayKey(Date.now())
  const fromDay = dayKey(Date.now() - (days - 1) * 86_400_000)
  const memberFilter = param(url, "member")
  const modelFilter = param(url, "model")
  return html(
    usagePage({
      member,
      org,
      records: usageRecent(db, org.id, {
        fromDay,
        toDay,
        member: memberFilter || undefined,
        model: modelFilter || undefined,
        limit: 300,
      }),
      totals: usageTotals(db, org.id, fromDay, toDay),
      rangeDays: days,
      memberFilter,
      modelFilter,
      members: listMembers(db, org.id),
      models: usageByModel(db, org.id, fromDay, toDay, 50),
    }),
  )
}

function showCredits(member: Member): Response {
  const org = orgOf(member)
  const now = Date.now()
  applyRecurringGrants(db, org.id, now)
  const from = dayKey(now - 29 * 86_400_000)
  return html(
    creditsPage({
      member,
      org,
      credits: listCredits(db, org.id),
      balance: creditBalance(db, org.id),
      reload: getReload(db, org.id),
      reloads: listReloads(db, org.id),
      canManage: canManage(member),
      spendMonth: usageTotals(db, org.id, from, dayKey(now)).costMicros,
    }),
  )
}

function showRules(member: Member, url?: URL): Response {
  const org = orgOf(member)
  return html(
    rulesPage({
      member,
      org,
      rules: listRules(db, org.id),
      caps: evaluateRules(db, org.id),
      canManage: canManage(member),
      banner: url && param(url, "error") ? errorNotice(param(url, "error")) : undefined,
    }),
  )
}

function showTokens(member: Member, created?: { token: string; name: string }): Response {
  const org = orgOf(member)
  return html(
    tokensPage({
      member,
      org,
      tokens: listTokens(db, org.id),
      created,
      canManage: canManage(member),
    }),
  )
}

function showSettings(member: Member): Response {
  const org = orgOf(member)
  return html(
    settingsPage({
      member,
      org,
      canManage: canManage(member),
      audit: listAudit(db, org.id),
      dataDir: config.data,
    }),
  )
}

/* Routing ---------------------------------------------------------------- */

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const segments = pathOf(url).split("/").filter(Boolean).map(decodeURIComponent)
  const method = req.method

  if (segments[0] === "assets") {
    if (segments[1] !== "console.js") return new Response("Not found", { status: 404 })
    return new Response(copyScript(), { headers: { "content-type": "text/javascript; charset=utf-8" } })
  }

  if (segments[0] === "api") {
    if (method === "POST" && !req.headers.has("authorization") && !sameOrigin(req, url)) {
      return json({ error: "forbidden", message: "Cross-site request blocked." }, 403)
    }
    return api(req, url, segments, method)
  }

  // The credential exchange is a non-browser client trading a password for a session.
  const credentialExchange = segments[0] === "login" || segments[0] === "setup"
  if (method === "POST" && !credentialExchange && !sameOrigin(req, url)) {
    return html(errorPage({ message: "Cross-site request blocked.", status: 403 }), 403)
  }

  if (method === "GET" && segments[0] === "setup") {
    if (orgCount(db) > 0) return go(viewer(req) ? "/" : "/login")
    return html(setupPage({ inviteRequired: config.invite !== "" }))
  }

  if (method === "POST" && segments[0] === "setup") {
    if (orgCount(db) > 0) return go("/login")
    const form = await req.formData()
    if (config.invite && text(form, "invite") !== config.invite) {
      return html(setupPage({ error: "That invite code is not valid.", inviteRequired: true }), 403)
    }
    const slug = slugify(text(form, "slug"))
    const handle = text(form, "handle").toLowerCase()
    const displayName = text(form, "displayName")
    const password = text(form, "password")
    if (!validSlug(slug)) reject("Use 2–40 lowercase letters, digits or hyphens for the slug.")
    if (!validHandle(handle)) reject("Use 2–30 lowercase letters, digits or hyphens for the handle.")
    const problem = passwordProblem(password)
    if (problem) return html(setupPage({ error: problem, inviteRequired: config.invite !== "" }), 400)
    const org = createOrg(db, { id: newID(), slug, name: text(form, "orgName") || displayName || slug })
    const member = createMember(db, {
      id: newID(),
      orgID: org.id,
      handle,
      displayName: displayName || handle,
      passwordHash: await hashPassword(password),
      role: "owner",
    })
    addAudit(db, { orgID: org.id, memberID: member.id, action: "workspace.created", detail: slug })
    addCredit(db, {
      id: newID(),
      orgID: org.id,
      name: "Starter credit",
      kind: "one_time",
      amountMicros: 5_000_000,
    })
    return session(req, member)
  }

  if (method === "GET" && segments[0] === "login") {
    if (orgCount(db) === 0) return go("/setup")
    if (viewer(req)) return go("/")
    return html(loginPage({}))
  }

  if (method === "POST" && segments[0] === "login") {
    if (!allow(`login:${client(req)}`, 10, 60_000))
      return html(loginPage({ error: "Too many attempts. Wait a minute and try again." }), 429)
    const form = await req.formData()
    const handle = text(form, "handle").toLowerCase()
    const found = findMemberForLogin(db, handle)
    const ok = found?.hash ? await verifyPassword(text(form, "password"), found.hash) : false
    if (!found || !ok) return html(loginPage({ error: "That handle and password do not match." }), 401)
    return session(req, found.member)
  }

  if (method === "POST" && segments[0] === "logout") {
    const response = go("/login")
    response.headers.append(
      "set-cookie",
      serializeCookie(sessionCookie, "", 0, config.base || "/", isSecure(req)),
    )
    return response
  }

  if (method !== "GET" && method !== "POST") return json({ error: "method_not_allowed" }, 405)

  const member = requireSession(req)
  if (member instanceof Response) return member
  const org = orgOf(member)
  const manage = canManage(member)

  if (method === "GET" && segments.length === 0) return landing(member)

  if (segments[0] === "usage" && method === "GET") return showUsage(member, url)

  if (segments[0] === "members") {
    if (method === "GET") return showMembers(member, url)
    if (!manage) return go("/members?error=owner-required")
    if (segments.length === 1) {
      const form = await req.formData()
      const handle = text(form, "handle").toLowerCase()
      const password = text(form, "password")
      if (!validHandle(handle)) return go("/members?error=handle")
      if (findMemberByHandle(db, handle)) return go("/members?error=handle")
      const problem = passwordProblem(password)
      if (problem) return go("/members?error=password")
      const role = text(form, "role") === "admin" ? "admin" : "member"
      const created = createMember(db, {
        id: newID(),
        orgID: org.id,
        handle,
        displayName: text(form, "displayName") || handle,
        passwordHash: await hashPassword(password),
        role,
      })
      addAudit(db, { orgID: org.id, memberID: member.id, action: "member.invited", detail: `@${created.handle}` })
      return go("/members")
    }
    const target = getMember(db, segments[1])
    if (!target || target.orgID !== org.id) return go("/members?error=member")
    const form = await req.formData()
    const role = text(form, "role")
    const nextRole = role === "owner" ? "owner" : role === "admin" ? "admin" : "member"
    if (target.role === "owner" && nextRole !== "owner" && ownerCount(db, org.id) === 1) {
      return go("/members?error=last-owner")
    }
    setMemberRole(db, target.id, nextRole)
    const cap = text(form, "cap")
    setMemberCap(db, target.id, cap ? (parseUSD(cap) ?? null) : null)
    addAudit(db, {
      orgID: org.id,
      memberID: member.id,
      action: "member.updated",
      detail: `@${target.handle} · ${nextRole}`,
    })
    return go("/members")
  }

  if (segments[0] === "credits") {
    if (method === "GET") return showCredits(member)
    if (!manage) return go("/credits")
    if (segments[1] === "reload") {
      const form = await req.formData()
      setReload(db, org.id, {
        enabled: form.get("enabled") === "1",
        thresholdMicros: parseUSD(text(form, "threshold")) ?? 0,
        amountMicros: parseUSD(text(form, "amount")) ?? 0,
      })
      addAudit(db, { orgID: org.id, memberID: member.id, action: "credits.reload.updated" })
      return go("/credits")
    }
    if (segments[2] === "delete") {
      if (deleteCredit(db, segments[1], org.id)) addAudit(db, { orgID: org.id, memberID: member.id, action: "credits.removed" })
      return go("/credits")
    }
    const form = await req.formData()
    const amountMicros = parseUSD(text(form, "amount"))
    if (amountMicros === undefined || amountMicros <= 0) return go("/credits")
    const kind = text(form, "kind") === "recurring" ? "recurring" : "one_time"
    const credit = addCredit(db, {
      id: newID(),
      orgID: org.id,
      name: text(form, "name") || (kind === "recurring" ? "Recurring credit" : "Credit pool"),
      kind,
      period: kind === "recurring" ? "month" : "total",
      amountMicros,
    })
    addAudit(db, { orgID: org.id, memberID: member.id, action: "credits.added", detail: money(credit.amountMicros) })
    return go("/credits")
  }

  if (segments[0] === "rules") {
    if (method === "GET") return showRules(member, url)
    if (!manage) return go("/rules")
    if (segments[2] === "toggle") {
      toggleRule(db, segments[1], org.id, text(await req.formData(), "enabled") === "1")
      return go("/rules")
    }
    if (segments[2] === "delete") {
      if (deleteRule(db, segments[1], org.id)) addAudit(db, { orgID: org.id, memberID: member.id, action: "rule.deleted" })
      return go("/rules")
    }
    const form = await req.formData()
    const scope = text(form, "scope")
    const period = text(form, "period")
    const target = text(form, "target")
    const limitMicros = parseUSD(text(form, "limit"))
    if (limitMicros === undefined || limitMicros <= 0) return go("/rules?error=limit")
    if (scope !== "org" && !target) return go("/rules?error=target")
    createRule(db, {
      id: newID(),
      orgID: org.id,
      name: text(form, "name") || "Spend rule",
      scope: scope === "member" ? "member" : scope === "model" ? "model" : "org",
      target: scope === "org" ? "" : target,
      limitMicros,
      period: period === "day" ? "day" : "month",
    })
    addAudit(db, { orgID: org.id, memberID: member.id, action: "rule.created", detail: text(form, "name") })
    return go("/rules")
  }

  if (segments[0] === "tokens") {
    if (method === "GET") return showTokens(member)
    if (segments[2] === "delete") {
      const token = listTokens(db, org.id).find((row) => row.id === segments[1])
      if (token && (manage || token.memberID === member.id)) {
        deleteToken(db, token.id, org.id)
        addAudit(db, { orgID: org.id, memberID: member.id, action: "token.revoked", detail: token.name })
      }
      return go("/tokens")
    }
    const form = await req.formData()
    const kind = text(form, "kind") === "admin" ? "admin" : "ingest"
    // Admin tokens read the whole workspace; only managers may mint one.
    if (kind === "admin" && !manage) return go("/tokens")
    const token = newToken()
    createToken(db, {
      id: newID(),
      orgID: org.id,
      memberID: member.id,
      name: text(form, "name") || "token",
      hash: token.hash,
      prefix: token.prefix,
      kind,
    })
    addAudit(db, { orgID: org.id, memberID: member.id, action: "token.created", detail: text(form, "name") })
    return showTokens(member, { token: token.token, name: text(form, "name") || "token" })
  }

  if (segments[0] === "settings") {
    if (method === "GET") return showSettings(member)
    if (!manage) return go("/settings")
    const form = await req.formData()
    const plan = text(form, "plan")
    updateOrg(db, org.id, {
      name: text(form, "name") || org.name,
      plan: ["team", "business", "enterprise"].includes(plan) ? plan : org.plan,
    })
    addAudit(db, { orgID: org.id, memberID: member.id, action: "workspace.updated" })
    return go("/settings")
  }

  return notFound(member)
}

export async function handler(req: Request): Promise<Response> {
  try {
    return secure(await route(req))
  } catch (error) {
    if (error instanceof Reject) return secure(html(errorPage({ message: error.message, status: 400 }), 400))
    console.error(error)
    return secure(html(errorPage({ message: "Something went wrong handling that request.", status: 500 }), 500))
  }
}

export const orbtConsole = { handler, db, listOrgs }
export default handler

/** Starts the HTTP server. The CLI's `serve` command and a direct run both use this. */
export function serve() {
  if (config.invite === "" && !["127.0.0.1", "localhost", "::1"].includes(config.host)) {
    console.warn("ORBT_CONSOLE_INVITE is empty with a non-loopback bind: the first visitor can create the workspace.")
  }
  const server = Bun.serve({
    hostname: config.host,
    port: config.port,
    maxRequestBodySize: config.limits.bodies,
    fetch: handler,
  })
  console.log(`OpenCode Console running at http://${server.hostname}:${server.port}${config.base || "/"}`)
  console.log(`Data directory: ${config.data}`)
  return server
}

// Tests import `handler`; only a real entrypoint opens a port.
if (import.meta.main) serve()
