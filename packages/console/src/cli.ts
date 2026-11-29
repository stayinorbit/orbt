import path from "node:path"
import { newID, newToken, slugify, validHandle, validSlug } from "./auth"
import { config } from "./config"
import {
  addAudit,
  addCredit,
  createMember,
  createOrg,
  createToken,
  creditBalance,
  evaluateRules,
  findMemberByHandle,
  findOrgBySlug,
  listCredits,
  listMembers,
  listOrgs,
  listTokens,
  openDatabase,
  orgCount,
  overview,
  setPasswordHash,
} from "./db"
import { compact, date, dayKey, money, timeAgo, toMicros } from "./format"
import { hashPassword, passwordProblem } from "./passwords"

const db = openDatabase(path.join(config.data, "console.db"))

const args = Bun.argv.slice(2)
const positionals: string[] = []
const flags = new Map<string, string[]>()

for (let index = 0; index < args.length; index++) {
  const arg = args[index]!
  if (!arg.startsWith("--")) {
    positionals.push(arg)
    continue
  }
  const [name, inline] = arg.slice(2).split("=")
  const next = args[index + 1]
  const value = inline ?? (next !== undefined && !next.startsWith("--") ? next : "true")
  if (inline === undefined && value !== "true") index++
  const list = flags.get(name) ?? []
  list.push(value)
  flags.set(name, list)
}

const flag = (name: string) => flags.get(name)?.[0]
const bool = (name: string) => flag(name) === "true"

function fail(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

function out(line = "") {
  process.stdout.write(`${line}\n`)
}

function pickOrg(value = flag("org")) {
  if (value) {
    const org = findOrgBySlug(db, value)
    if (!org) fail(`No workspace with slug "${value}".`)
    return org
  }
  if (orgCount(db) === 0) fail("No workspace yet. Create one with `org create`.")
  const orgs = listOrgs(db)
  if (orgs.length > 1) fail("Several workspaces exist. Pass --org <slug>.")
  return orgs[0]!
}

async function readPassword(label: string): Promise<string> {
  const fromEnv = process.env.ORBT_CONSOLE_PASSWORD
  if (fromEnv) return fromEnv
  const value = flag("password")
  if (value && value !== "true") return value
  if (!process.stdin.isTTY) fail(`Pass --password or set ORBT_CONSOLE_PASSWORD to set the ${label} password.`)
  process.stdout.write(`${label} password: `)
  const input = await new Promise<string>((resolve) => {
    process.stdin.setRawMode?.(true)
    let value = ""
    const onData = (data: Buffer) => {
      const chunk = data.toString()
      if (chunk.includes("\r") || chunk.includes("\n")) {
        process.stdin.off("data", onData)
        process.stdin.setRawMode?.(false)
        process.stdout.write("\n")
        resolve(value)
        return
      }
      if (chunk === "\u0003") process.exit(1)
      value += chunk
    }
    process.stdin.on("data", onData)
  })
  return input
}

async function requirePassword(label: string) {
  const password = await readPassword(label)
  const problem = passwordProblem(password)
  if (problem) fail(problem)
  return password
}

function usage() {
  out("OpenCode Console CLI")
  out("")
  out("  console org create --name <name> --handle <handle> [--slug <slug>] [--password <pw>]")
  out("  console org list")
  out("  console member add --handle <handle> --name <name> [--role admin|member] [--org <slug>]")
  out("  console member list [--org <slug>]")
  out("  console member password --handle <handle> [--password <pw>]")
  out("  console token create --name <name> [--kind ingest|admin] [--member <handle>] [--org <slug>]")
  out("  console token list [--org <slug>]")
  out("  console spend [--org <slug>] [--days 30] [--json]")
  out("  console serve")
  out("")
  out(`Data directory: ${config.data}`)
}

async function orgCreate() {
  const name = flag("name") ?? positionals[2]
  const handle = (flag("handle") ?? "").toLowerCase()
  const slug = slugify(flag("slug") ?? name ?? "")
  if (!name) fail("Pass --name for the workspace.")
  if (!validSlug(slug)) fail("Use 2 to 40 lowercase letters, digits or hyphens for the slug.")
  if (!validHandle(handle)) fail("Use 2 to 30 lowercase letters, digits or hyphens for the handle.")
  if (findOrgBySlug(db, slug)) fail(`Workspace "${slug}" already exists.`)
  if (findMemberByHandle(db, handle)) fail(`Handle "${handle}" is already taken.`)
  const password = await requirePassword(handle)
  const org = createOrg(db, { id: newID(), slug, name })
  const member = createMember(db, {
    id: newID(),
    orgID: org.id,
    handle,
    displayName: flag("display-name") ?? handle,
    passwordHash: await hashPassword(password),
    role: "owner",
  })
  addCredit(db, { id: newID(), orgID: org.id, name: "Starter credit", kind: "one_time", amountMicros: toMicros(5) })
  addAudit(db, { orgID: org.id, memberID: member.id, action: "workspace.created", detail: slug })
  out(`Created workspace ${org.name} (/${org.slug}) with owner @${member.handle}.`)
  out("Run `console serve` and sign in, or create a token with `console token create`.")
}

function orgList() {
  const orgs = listOrgs(db)
  if (orgs.length === 0) return out("No workspaces yet.")
  out(["SLUG", "NAME", "PLAN", "MEMBERS", "CREATED"].join("\t"))
  for (const org of orgs) {
    out([`/${org.slug}`, org.name, org.plan, listMembers(db, org.id).length, date(org.timeCreated)].join("\t"))
  }
}

async function memberAdd() {
  const org = pickOrg()
  const handle = (flag("handle") ?? positionals[2] ?? "").toLowerCase()
  const name = flag("name") ?? positionals[3] ?? handle
  const role = flag("role") === "admin" ? "admin" : "member"
  if (!validHandle(handle)) fail("Use 2 to 30 lowercase letters, digits or hyphens for the handle.")
  if (findMemberByHandle(db, handle)) fail(`Handle "${handle}" is already taken.`)
  const password = await requirePassword(handle)
  const member = createMember(db, {
    id: newID(),
    orgID: org.id,
    handle,
    displayName: name,
    passwordHash: await hashPassword(password),
    role,
  })
  addAudit(db, { orgID: org.id, action: "member.invited", detail: `@${member.handle}` })
  out(`Added @${member.handle} to /${org.slug} as ${member.role}.`)
}

function memberList() {
  const org = pickOrg()
  const members = listMembers(db, org.id)
  if (members.length === 0) return out("No members yet.")
  out(["HANDLE", "NAME", "ROLE", "CAP"].join("\t"))
  for (const member of members) {
    out([
      `@${member.handle}`,
      member.displayName,
      member.role,
      member.capMicros === null ? "none" : money(member.capMicros),
    ].join("\t"))
  }
}

async function memberPassword() {
  const org = pickOrg()
  const handle = (flag("handle") ?? positionals[2] ?? "").toLowerCase()
  const member = findMemberByHandle(db, handle)
  if (!member || member.orgID !== org.id) fail(`No member @${handle} in /${org.slug}.`)
  const password = await requirePassword(handle)
  setPasswordHash(db, member.id, await hashPassword(password))
  addAudit(db, { orgID: org.id, action: "member.password", detail: `@${member.handle}` })
  out(`Updated the password for @${member.handle}.`)
}

function tokenCreate() {
  const org = pickOrg()
  const name = flag("name") ?? positionals[2] ?? "token"
  const kind = flag("kind") === "admin" ? "admin" : "ingest"
  const requested = (flag("member") ?? "").toLowerCase()
  const member = requested
    ? findMemberByHandle(db, requested)
    : listMembers(db, org.id).find((row) => row.role === "owner")
  if (!member || member.orgID !== org.id) fail(requested ? `No member @${requested} in /${org.slug}.` : "Add a member first.")
  const token = newToken()
  createToken(db, {
    id: newID(),
    orgID: org.id,
    memberID: member.id,
    name,
    hash: token.hash,
    prefix: token.prefix,
    kind,
  })
  addAudit(db, { orgID: org.id, memberID: member.id, action: "token.created", detail: name })
  out(`Created ${kind} token "${name}" for @${member.handle}.`)
  out("")
  out(token.token)
  out("")
  out("Copy it now; only its hash is stored.")
}

function tokenList() {
  const org = pickOrg()
  const tokens = listTokens(db, org.id)
  if (tokens.length === 0) return out("No tokens yet.")
  out(["NAME", "KIND", "PREFIX", "CREATED", "LAST USED"].join("\t"))
  for (const token of tokens) {
    out([
      token.name,
      token.kind,
      `${token.prefix}…`,
      date(token.timeCreated),
      token.timeUsed ? timeAgo(token.timeUsed) : "never",
    ].join("\t"))
  }
}

function spend() {
  const org = pickOrg()
  const days = Math.max(1, Math.min(365, Number(flag("days") ?? 30) || 30))
  const now = Date.now()
  const from = dayKey(now - (days - 1) * 86_400_000)
  const to = dayKey(now)
  const data = overview(db, org.id, now)
  const rules = evaluateRules(db, org.id, now)
  const credits = creditBalance(db, org.id)
  if (bool("json")) {
    out(
      JSON.stringify(
        {
          org: { slug: org.slug, name: org.name },
          range: { from, to, days },
          today: data.today,
          week: data.week,
          month: data.month,
          lifetime: data.lifetime,
          models: data.models,
          members: data.members,
          balance: credits,
          credits: listCredits(db, org.id),
          rules,
        },
        null,
        2,
      ),
    )
    return
  }
  out(`${org.name} (/${org.slug}) · last ${days} days (${from} to ${to})`)
  out("")
  out(`Today       ${money(data.today.costMicros)}  ${compact(data.today.calls)} calls`)
  out(`Last 7d     ${money(data.week.costMicros)}  ${compact(data.week.calls)} calls`)
  out(`Last 30d    ${money(data.month.costMicros)}  ${compact(data.month.calls)} calls`)
  out(`Lifetime    ${money(data.lifetime.costMicros)}  ${compact(data.lifetime.calls)} calls`)
  out(`Balance     ${money(credits.totalMicros)}  (${money(credits.recurringMicros)} recurring, ${money(credits.oneTimeMicros)} one-time)`)
  if (data.models.length > 0) {
    out("")
    out("Top models")
    for (const model of data.models) {
      out(`  ${money(model.costMicros).padStart(10)}  ${compact(model.calls).padStart(7)}  ${model.providerID}/${model.modelID}${model.variant ? `#${model.variant}` : ""}`)
    }
  }
  if (data.members.length > 0) {
    out("")
    out("Members this week")
    for (const member of data.members) {
      out(`  ${money(member.costMicros).padStart(10)}  ${compact(member.calls).padStart(7)}  @${member.member}`)
    }
  }
  if (rules.length > 0) {
    out("")
    out("Spend rules")
    for (const rule of rules) {
      out(
        `  ${rule.exceeded ? "REACHED" : "within "}  ${money(rule.spentMicros)} / ${money(rule.limitMicros)}  ${rule.name} (${rule.period})`,
      )
    }
  }
}

const [group, action] = positionals

switch (`${group ?? ""}:${action ?? ""}`) {
  case "org:create":
    await orgCreate()
    break
  case "org:list":
  case "org:":
    orgList()
    break
  case "member:add":
    await memberAdd()
    break
  case "member:list":
  case "member:":
    memberList()
    break
  case "member:password":
    await memberPassword()
    break
  case "token:create":
    tokenCreate()
    break
  case "token:list":
  case "token:":
    tokenList()
    break
  case "spend:":
  case "spend":
    spend()
    break
  case "serve:":
  case "serve":
    await (await import("./index")).serve()
    break
  default:
    if (group === undefined || group === "help" || bool("help")) usage()
    else fail(`Unknown command "${group}${action ? ` ${action}` : ""}". Run \`console help\`.`)
}
