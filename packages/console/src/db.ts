import { Database } from "bun:sqlite"
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import path from "node:path"
import { dayKey, dayStart, nextMonth } from "./format"

export type Org = {
  id: string
  slug: string
  name: string
  plan: string
  timeCreated: number
}

export type Member = {
  id: string
  orgID: string
  handle: string
  displayName: string
  role: "owner" | "admin" | "member"
  capMicros: number | null
  timeCreated: number
}

export type TokenRow = {
  id: string
  memberID: string
  name: string
  prefix: string
  kind: "ingest" | "admin"
  timeCreated: number
  timeUsed: number | null
}

export type Credit = {
  id: string
  name: string
  kind: "recurring" | "one_time"
  period: "total" | "month"
  amountMicros: number
  remainingMicros: number
  timeCreated: number
  timeResets: number | null
}

export type Rule = {
  id: string
  name: string
  scope: "org" | "member" | "model"
  target: string
  limitMicros: number
  period: "day" | "month"
  enabled: boolean
  timeCreated: number
}

export type Reload = {
  enabled: boolean
  thresholdMicros: number
  amountMicros: number
  timeLast: number | null
}

export type Tokens = {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

export type UsageTotals = {
  costMicros: number
  calls: number
  tokens: Tokens
  members: number
  sessions: number
}

export type UsageDay = { day: string; costMicros: number; calls: number }
export type UsageModel = { providerID: string; modelID: string; variant: string | null; costMicros: number; calls: number; tokens: number }
export type UsageMember = { member: string; costMicros: number; calls: number }
export type UsageRecord = {
  id: string
  day: string
  member: string | null
  projectID: string | null
  providerID: string
  modelID: string
  variant: string | null
  calls: number
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
  costMicros: number
  source: string
  timeCreated: number
}

export type UsageInput = {
  eventID: string
  orgID: string
  member: string | null
  projectID: string | null
  sessionID: string | null
  providerID: string
  modelID: string
  variant: string | null
  calls: number
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
  costMicros: number
  source: string
  device: string | null
  day: string
  time: number
}

export type CapStatus = {
  id: string
  name: string
  scope: Rule["scope"]
  target: string
  period: Rule["period"]
  limitMicros: number
  spentMicros: number
  remainingMicros: number
  exceeded: boolean
}

const schema = `
create table if not exists console_org (
  id text primary key,
  slug text not null unique,
  name text not null,
  plan text not null default 'team',
  time_created integer not null,
  time_updated integer not null
);

create table if not exists console_member (
  id text primary key,
  org_id text not null references console_org(id) on delete cascade,
  handle text not null unique,
  display_name text not null,
  password_hash text,
  role text not null default 'member',
  cap_micros integer,
  time_created integer not null,
  time_updated integer not null
);

create table if not exists console_token (
  id text primary key,
  org_id text not null references console_org(id) on delete cascade,
  member_id text not null references console_member(id) on delete cascade,
  name text not null default 'token',
  hash text not null unique,
  prefix text not null,
  kind text not null default 'ingest',
  time_created integer not null,
  time_used integer
);

create table if not exists console_usage (
  id text primary key,
  event_id text not null unique,
  org_id text not null references console_org(id) on delete cascade,
  member text,
  project_id text,
  session_id text,
  provider_id text not null,
  model_id text not null,
  variant text,
  calls integer not null default 0,
  input integer not null default 0,
  output integer not null default 0,
  reasoning integer not null default 0,
  cache_read integer not null default 0,
  cache_write integer not null default 0,
  cost_micros integer not null default 0,
  source text not null default 'cli',
  device text,
  day text not null,
  time_created integer not null
);

create table if not exists console_credit (
  id text primary key,
  org_id text not null references console_org(id) on delete cascade,
  name text not null,
  kind text not null default 'one_time',
  period text not null default 'total',
  amount_micros integer not null,
  remaining_micros integer not null,
  time_created integer not null,
  time_resets integer
);

create table if not exists console_rule (
  id text primary key,
  org_id text not null references console_org(id) on delete cascade,
  name text not null,
  scope text not null default 'org',
  target text not null default '',
  limit_micros integer not null,
  period text not null default 'month',
  enabled integer not null default 1,
  time_created integer not null
);

create table if not exists console_reload (
  org_id text primary key references console_org(id) on delete cascade,
  enabled integer not null default 0,
  threshold_micros integer not null default 0,
  amount_micros integer not null default 0,
  time_last integer
);

create table if not exists console_reload_event (
  id text primary key,
  org_id text not null references console_org(id) on delete cascade,
  amount_micros integer not null,
  reason text not null,
  time_created integer not null
);

create table if not exists console_audit (
  id text primary key,
  org_id text not null references console_org(id) on delete cascade,
  member_id text,
  action text not null,
  detail text not null default '',
  time_created integer not null
);

create index if not exists console_usage_org_day on console_usage(org_id, day);
create index if not exists console_usage_org_model on console_usage(org_id, provider_id, model_id);
create index if not exists console_usage_org_member on console_usage(org_id, member);
create index if not exists console_member_org on console_member(org_id);
create index if not exists console_token_org on console_token(org_id);
create index if not exists console_credit_org on console_credit(org_id);
create index if not exists console_rule_org on console_rule(org_id);
create index if not exists console_audit_org on console_audit(org_id, time_created desc);
`

export function openDatabase(file: string): Database {
  mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file, { create: true })
  db.exec("pragma journal_mode = wal")
  db.exec("pragma foreign_keys = on")
  db.exec(schema)
  return db
}

/* Organisations ---------------------------------------------------------- */

const orgColumns = `id, slug, name, plan, time_created as timeCreated`

export function createOrg(
  db: Database,
  input: { id: string; slug: string; name: string; plan?: string },
): Org {
  const now = Date.now()
  db.query(
    `insert into console_org (id, slug, name, plan, time_created, time_updated)
     values (?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.slug, input.name, input.plan ?? "team", now, now)
  return getOrg(db, input.id)!
}

export function getOrg(db: Database, id: string): Org | null {
  return db.query(`select ${orgColumns} from console_org where id = ?`).get(id) as Org | null
}

export function findOrgBySlug(db: Database, slug: string): Org | null {
  return db.query(`select ${orgColumns} from console_org where slug = ?`).get(slug) as Org | null
}

export function listOrgs(db: Database): Org[] {
  return db.query(`select ${orgColumns} from console_org order by time_created`).all() as Org[]
}

export function orgCount(db: Database): number {
  return (db.query(`select count(*) as count from console_org`).get() as { count: number }).count
}

export function updateOrg(db: Database, id: string, input: { name: string; plan: string }): void {
  db.query(`update console_org set name = ?, plan = ?, time_updated = ? where id = ?`).run(
    input.name,
    input.plan,
    Date.now(),
    id,
  )
}

/* Members ---------------------------------------------------------------- */

const memberColumns = `
  id, org_id as orgID, handle, display_name as displayName, role,
  cap_micros as capMicros, time_created as timeCreated
`

export function createMember(
  db: Database,
  input: {
    id: string
    orgID: string
    handle: string
    displayName: string
    passwordHash?: string | null
    role?: Member["role"]
    capMicros?: number | null
  },
): Member {
  const now = Date.now()
  db.query(
    `insert into console_member
       (id, org_id, handle, display_name, password_hash, role, cap_micros, time_created, time_updated)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.orgID,
    input.handle,
    input.displayName,
    input.passwordHash ?? null,
    input.role ?? "member",
    input.capMicros ?? null,
    now,
    now,
  )
  return getMember(db, input.id)!
}

/** Login needs the password hash, which never appears in the view-facing `Member`. */
export function findMemberForLogin(
  db: Database,
  handle: string,
): { member: Member; hash: string | null } | null {
  const row = db
    .query(`select ${memberColumns}, password_hash as hash from console_member where handle = ?`)
    .get(handle) as (Member & { hash: string | null }) | null
  if (!row) return null
  return { member: row, hash: row.hash }
}

export function getMember(db: Database, id: string): Member | null {
  return db.query(`select ${memberColumns} from console_member where id = ?`).get(id) as Member | null
}

export function findMemberByHandle(db: Database, handle: string): Member | null {
  return db.query(`select ${memberColumns} from console_member where handle = ?`).get(handle) as Member | null
}

export function listMembers(db: Database, orgID: string): Member[] {
  return db
    .query(
      `select ${memberColumns} from console_member where org_id = ?
       order by case role when 'owner' then 0 when 'admin' then 1 else 2 end, handle`,
    )
    .all(orgID) as Member[]
}

export function setPasswordHash(db: Database, memberID: string, hash: string): void {
  db.query(`update console_member set password_hash = ?, time_updated = ? where id = ?`).run(hash, Date.now(), memberID)
}

export function setMemberRole(db: Database, memberID: string, role: Member["role"]): void {
  db.query(`update console_member set role = ?, time_updated = ? where id = ?`).run(role, Date.now(), memberID)
}

export function setMemberCap(db: Database, memberID: string, capMicros: number | null): void {
  db.query(`update console_member set cap_micros = ?, time_updated = ? where id = ?`).run(
    capMicros,
    Date.now(),
    memberID,
  )
}

export function renameMember(db: Database, memberID: string, displayName: string, handle: string): void {
  db.query(`update console_member set display_name = ?, handle = ?, time_updated = ? where id = ?`).run(
    displayName,
    handle,
    Date.now(),
    memberID,
  )
}

export function deleteMember(db: Database, memberID: string): boolean {
  return db.query(`delete from console_member where id = ?`).run(memberID).changes > 0
}

export function ownerCount(db: Database, orgID: string): number {
  return (
    db.query(`select count(*) as count from console_member where org_id = ? and role = 'owner'`).get(orgID) as {
      count: number
    }
  ).count
}

/* Tokens ----------------------------------------------------------------- */

export function createToken(
  db: Database,
  input: { id: string; orgID: string; memberID: string; name: string; hash: string; prefix: string; kind: TokenRow["kind"] },
): void {
  db.query(
    `insert into console_token (id, org_id, member_id, name, hash, prefix, kind, time_created, time_used)
     values (?, ?, ?, ?, ?, ?, ?, ?, null)`,
  ).run(input.id, input.orgID, input.memberID, input.name, input.hash, input.prefix, input.kind, Date.now())
}

export function listTokens(db: Database, orgID: string): TokenRow[] {
  return db
    .query(
      `select id, member_id as memberID, name, prefix, kind, time_created as timeCreated, time_used as timeUsed
       from console_token where org_id = ? order by time_created desc`,
    )
    .all(orgID) as TokenRow[]
}

export function findToken(
  db: Database,
  hash: string,
): { id: string; orgID: string; memberID: string; kind: TokenRow["kind"]; timeUsed: number | null } | null {
  return db
    .query(
      `select id, org_id as orgID, member_id as memberID, kind, time_used as timeUsed
       from console_token where hash = ?`,
    )
    .get(hash) as { id: string; orgID: string; memberID: string; kind: TokenRow["kind"]; timeUsed: number | null } | null
}

/** Only writes once a minute, so an authenticated read is not a database write. */
export function touchToken(db: Database, id: string, timeUsed: number | null): void {
  if (timeUsed && Date.now() - timeUsed < 60_000) return
  db.query(`update console_token set time_used = ? where id = ?`).run(Date.now(), id)
}

export function deleteToken(db: Database, id: string, orgID: string): boolean {
  return db.query(`delete from console_token where id = ? and org_id = ?`).run(id, orgID).changes > 0
}

/* Usage ------------------------------------------------------------------ */

/**
 * Upserts one usage entry. The id is derived from the entry's identity, so a retried sync
 * refreshes the same row instead of double counting a day.
 */
export function recordUsage(db: Database, input: UsageInput): boolean {
  const existing = db.query(`select 1 from console_usage where event_id = ?`).get(input.eventID)
  db.query(
    `insert into console_usage
       (id, event_id, org_id, member, project_id, session_id, provider_id, model_id, variant,
        calls, input, output, reasoning, cache_read, cache_write, cost_micros, source, device, day, time_created)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict(event_id) do update set
       member = excluded.member,
       project_id = excluded.project_id,
       session_id = excluded.session_id,
       calls = excluded.calls,
       input = excluded.input,
       output = excluded.output,
       reasoning = excluded.reasoning,
       cache_read = excluded.cache_read,
       cache_write = excluded.cache_write,
       cost_micros = excluded.cost_micros,
       source = excluded.source,
       device = excluded.device,
       day = excluded.day,
       time_created = excluded.time_created`,
  ).run(
    randomUUID(),
    input.eventID,
    input.orgID,
    input.member,
    input.projectID,
    input.sessionID,
    input.providerID,
    input.modelID,
    input.variant,
    input.calls,
    input.input,
    input.output,
    input.reasoning,
    input.cacheRead,
    input.cacheWrite,
    input.costMicros,
    input.source,
    input.device,
    input.day,
    input.time,
  )
  return existing === null
}

type TotalsRow = {
  costMicros: number | null
  calls: number | null
  input: number | null
  output: number | null
  reasoning: number | null
  cacheRead: number | null
  cacheWrite: number | null
  members: number
  sessions: number
}

export function usageTotals(db: Database, orgID: string, fromDay: string, toDay: string): UsageTotals {
  const row = db
    .query(
      `select
         coalesce(sum(cost_micros), 0) as costMicros,
         coalesce(sum(calls), 0) as calls,
         coalesce(sum(input), 0) as input,
         coalesce(sum(output), 0) as output,
         coalesce(sum(reasoning), 0) as reasoning,
         coalesce(sum(cache_read), 0) as cacheRead,
         coalesce(sum(cache_write), 0) as cacheWrite,
         count(distinct member) as members,
         count(distinct session_id) as sessions
       from console_usage
       where org_id = ? and day >= ? and day <= ?`,
    )
    .get(orgID, fromDay, toDay) as TotalsRow
  return {
    costMicros: row.costMicros ?? 0,
    calls: row.calls ?? 0,
    tokens: {
      input: row.input ?? 0,
      output: row.output ?? 0,
      reasoning: row.reasoning ?? 0,
      cacheRead: row.cacheRead ?? 0,
      cacheWrite: row.cacheWrite ?? 0,
    },
    members: row.members ?? 0,
    sessions: row.sessions ?? 0,
  }
}

export function usageByDay(db: Database, orgID: string, fromDay: string, toDay: string): UsageDay[] {
  return db
    .query(
      `select day, coalesce(sum(cost_micros), 0) as costMicros, coalesce(sum(calls), 0) as calls
       from console_usage where org_id = ? and day >= ? and day <= ?
       group by day order by day`,
    )
    .all(orgID, fromDay, toDay) as UsageDay[]
}

export function usageByModel(
  db: Database,
  orgID: string,
  fromDay: string,
  toDay: string,
  limit = 10,
): UsageModel[] {
  return db
    .query(
      `select provider_id as providerID, model_id as modelID, variant,
              coalesce(sum(cost_micros), 0) as costMicros,
              coalesce(sum(calls), 0) as calls,
              coalesce(sum(input + output + reasoning + cache_read + cache_write), 0) as tokens
       from console_usage where org_id = ? and day >= ? and day <= ?
       group by provider_id, model_id, variant
       order by costMicros desc limit ?`,
    )
    .all(orgID, fromDay, toDay, limit) as UsageModel[]
}

export function usageByMember(
  db: Database,
  orgID: string,
  fromDay: string,
  toDay: string,
  limit = 10,
): UsageMember[] {
  return db
    .query(
      `select coalesce(member, 'unattributed') as member,
              coalesce(sum(cost_micros), 0) as costMicros,
              coalesce(sum(calls), 0) as calls
       from console_usage where org_id = ? and day >= ? and day <= ?
       group by coalesce(member, 'unattributed')
       order by costMicros desc limit ?`,
    )
    .all(orgID, fromDay, toDay, limit) as UsageMember[]
}

export function usageRecent(
  db: Database,
  orgID: string,
  input: { fromDay?: string; toDay?: string; member?: string; model?: string; limit?: number } = {},
): UsageRecord[] {
  const conditions = ["org_id = ?"]
  const values: Array<string | number> = [orgID]
  if (input.fromDay) {
    conditions.push("day >= ?")
    values.push(input.fromDay)
  }
  if (input.toDay) {
    conditions.push("day <= ?")
    values.push(input.toDay)
  }
  if (input.member) {
    conditions.push("member = ?")
    values.push(input.member)
  }
  if (input.model) {
    conditions.push("(provider_id || '/' || model_id) = ?")
    values.push(input.model)
  }
  values.push(input.limit ?? 200)
  return db
    .query(
      `select id, day, member, project_id as projectID, provider_id as providerID, model_id as modelID, variant,
              calls, input, output, reasoning, cache_read as cacheRead, cache_write as cacheWrite,
              cost_micros as costMicros, source, time_created as timeCreated
       from console_usage
       where ${conditions.join(" and ")}
       order by day desc, time_created desc
       limit ?`,
    )
    .all(...values) as UsageRecord[]
}

/** Spend for one member inside a window, used by the members table. */
export function memberSpend(
  db: Database,
  orgID: string,
  member: string,
  fromDay: string,
  toDay: string,
): { costMicros: number; calls: number } {
  return db
    .query(
      `select coalesce(sum(cost_micros), 0) as costMicros, coalesce(sum(calls), 0) as calls
       from console_usage where org_id = ? and member = ? and day >= ? and day <= ?`,
    )
    .get(orgID, member, fromDay, toDay) as { costMicros: number; calls: number }
}

export function usageMemberTotals(db: Database, orgID: string, member: string): UsageTotals {  const row = db
    .query(
      `select
         coalesce(sum(cost_micros), 0) as costMicros,
         coalesce(sum(calls), 0) as calls,
         coalesce(sum(input), 0) as input,
         coalesce(sum(output), 0) as output,
         coalesce(sum(reasoning), 0) as reasoning,
         coalesce(sum(cache_read), 0) as cacheRead,
         coalesce(sum(cache_write), 0) as cacheWrite,
         count(distinct session_id) as sessions
       from console_usage where org_id = ? and member = ?`,
    )
    .get(orgID, member) as TotalsRow
  return {
    costMicros: row.costMicros ?? 0,
    calls: row.calls ?? 0,
    tokens: {
      input: row.input ?? 0,
      output: row.output ?? 0,
      reasoning: row.reasoning ?? 0,
      cacheRead: row.cacheRead ?? 0,
      cacheWrite: row.cacheWrite ?? 0,
    },
    members: 1,
    sessions: row.sessions ?? 0,
  }
}

/** Spend for one window, used by caps and credit deduction. */
export function spendBetween(db: Database, orgID: string, from: number, to: number): number {
  const row = db
    .query(
      `select coalesce(sum(cost_micros), 0) as costMicros from console_usage
       where org_id = ? and day >= ? and day <= ?`,
    )
    .get(orgID, dayKey(from), dayKey(to)) as { costMicros: number }
  return row.costMicros
}

/* Credits ---------------------------------------------------------------- */

const creditColumns = `
  id, name, kind, period, amount_micros as amountMicros, remaining_micros as remainingMicros,
  time_created as timeCreated, time_resets as timeResets
`

export function addCredit(
  db: Database,
  input: {
    id: string
    orgID: string
    name: string
    kind: Credit["kind"]
    period?: Credit["period"]
    amountMicros: number
  },
): Credit {
  const now = Date.now()
  const resets = input.kind === "recurring" && (input.period ?? "month") === "month" ? nextMonth(now) : null
  db.query(
    `insert into console_credit
       (id, org_id, name, kind, period, amount_micros, remaining_micros, time_created, time_resets)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.orgID,
    input.name,
    input.kind,
    input.period ?? "total",
    input.amountMicros,
    input.amountMicros,
    now,
    resets,
  )
  return db.query(`select ${creditColumns} from console_credit where id = ?`).get(input.id) as Credit
}

export function listCredits(db: Database, orgID: string): Credit[] {
  return db
    .query(`select ${creditColumns} from console_credit where org_id = ? order by time_created desc`)
    .all(orgID) as Credit[]
}

export function deleteCredit(db: Database, id: string, orgID: string): boolean {
  return db.query(`delete from console_credit where id = ? and org_id = ?`).run(id, orgID).changes > 0
}

/** Recurring lots refill at the start of each month. */
export function applyRecurringGrants(db: Database, orgID: string, now = Date.now()): void {
  const rows = db
    .query(`select id, amount_micros as amountMicros, time_resets as timeResets from console_credit
            where org_id = ? and kind = 'recurring' and time_resets is not null and time_resets <= ?`)
    .all(orgID, now) as Array<{ id: string; amountMicros: number; timeResets: number }>
  for (const row of rows) {
    db.query(`update console_credit set remaining_micros = ?, time_resets = ? where id = ?`).run(
      row.amountMicros,
      nextMonth(now),
      row.id,
    )
  }
}

export function creditBalance(db: Database, orgID: string): { recurringMicros: number; oneTimeMicros: number; totalMicros: number } {
  const row = db
    .query(
      `select
         coalesce(sum(case when kind = 'recurring' then remaining_micros else 0 end), 0) as recurringMicros,
         coalesce(sum(case when kind = 'one_time' then remaining_micros else 0 end), 0) as oneTimeMicros,
         coalesce(sum(remaining_micros), 0) as totalMicros
       from console_credit where org_id = ?`,
    )
    .get(orgID) as { recurringMicros: number; oneTimeMicros: number; totalMicros: number }
  return row
}

/** Draws a cost down from the oldest lots first and returns what could not be covered. */
export function deductCredits(db: Database, orgID: string, amountMicros: number): number {
  let left = amountMicros
  const lots = db
    .query(`select id, remaining_micros as remaining from console_credit
            where org_id = ? and remaining_micros > 0 order by time_created`)
    .all(orgID) as Array<{ id: string; remaining: number }>
  for (const lot of lots) {
    if (left <= 0) break
    const take = Math.min(lot.remaining, left)
    db.query(`update console_credit set remaining_micros = remaining_micros - ? where id = ?`).run(take, lot.id)
    left -= take
  }
  return left
}

/* Rules ------------------------------------------------------------------ */

const ruleColumns = `
  id, name, scope, target, limit_micros as limitMicros, period, enabled, time_created as timeCreated
`

type RuleRow = Omit<Rule, "enabled"> & { enabled: number }

const toRule = (row: RuleRow): Rule => ({ ...row, enabled: row.enabled !== 0 })

export function createRule(
  db: Database,
  input: { id: string; orgID: string; name: string; scope: Rule["scope"]; target: string; limitMicros: number; period: Rule["period"] },
): Rule {
  db.query(
    `insert into console_rule (id, org_id, name, scope, target, limit_micros, period, enabled, time_created)
     values (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  ).run(input.id, input.orgID, input.name, input.scope, input.target, input.limitMicros, input.period, Date.now())
  return findRule(db, input.id)!
}

export function findRule(db: Database, id: string): Rule | null {
  const row = db.query(`select ${ruleColumns} from console_rule where id = ?`).get(id) as RuleRow | null
  return row ? toRule(row) : null
}

export function listRules(db: Database, orgID: string): Rule[] {
  return (db.query(`select ${ruleColumns} from console_rule where org_id = ? order by time_created`).all(orgID) as RuleRow[]).map(
    toRule,
  )
}

export function toggleRule(db: Database, id: string, orgID: string, enabled: boolean): void {
  db.query(`update console_rule set enabled = ? where id = ? and org_id = ?`).run(enabled ? 1 : 0, id, orgID)
}

export function deleteRule(db: Database, id: string, orgID: string): boolean {
  return db.query(`delete from console_rule where id = ? and org_id = ?`).run(id, orgID).changes > 0
}

function periodStart(period: Rule["period"], now: number): number {
  if (period === "day") return dayStart(dayKey(now))
  const value = new Date(now)
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1)
}

function ruleSpend(db: Database, orgID: string, rule: Rule, now: number): number {
  const from = periodStart(rule.period, now)
  const to = now
  const conditions = ["org_id = ?", "day >= ?", "day <= ?"]
  const values: Array<string | number> = [orgID, dayKey(from), dayKey(to)]
  if (rule.scope === "member") {
    conditions.push("member = ?")
    values.push(rule.target)
  }
  if (rule.scope === "model") {
    conditions.push("(provider_id || '/' || model_id) = ? or model_id = ?")
    values.push(rule.target, rule.target)
  }
  const row = db
    .query(
      `select coalesce(sum(cost_micros), 0) as costMicros from console_usage where ${conditions.join(" and ")}`,
    )
    .get(...values) as { costMicros: number }
  return row.costMicros
}

export function evaluateRules(db: Database, orgID: string, now = Date.now()): CapStatus[] {
  return listRules(db, orgID)
    .filter((rule) => rule.enabled)
    .map((rule) => {
      const spentMicros = ruleSpend(db, orgID, rule, now)
      const remainingMicros = Math.max(0, rule.limitMicros - spentMicros)
      return {
        id: rule.id,
        name: rule.name,
        scope: rule.scope,
        target: rule.target,
        period: rule.period,
        limitMicros: rule.limitMicros,
        spentMicros,
        remainingMicros,
        exceeded: spentMicros >= rule.limitMicros,
      }
    })
}

/* Auto reload ------------------------------------------------------------ */

export function getReload(db: Database, orgID: string): Reload {
  const row = db
    .query(
      `select enabled, threshold_micros as thresholdMicros, amount_micros as amountMicros, time_last as timeLast
       from console_reload where org_id = ?`,
    )
    .get(orgID) as (Omit<Reload, "enabled"> & { enabled: number }) | null
  if (!row) return { enabled: false, thresholdMicros: 0, amountMicros: 0, timeLast: null }
  return { ...row, enabled: row.enabled !== 0 }
}

export function setReload(
  db: Database,
  orgID: string,
  input: { enabled: boolean; thresholdMicros: number; amountMicros: number },
): void {
  db.query(
    `insert into console_reload (org_id, enabled, threshold_micros, amount_micros, time_last)
     values (?, ?, ?, ?, null)
     on conflict(org_id) do update set
       enabled = excluded.enabled,
       threshold_micros = excluded.threshold_micros,
       amount_micros = excluded.amount_micros`,
  ).run(orgID, input.enabled ? 1 : 0, input.thresholdMicros, input.amountMicros)
}

export function listReloads(db: Database, orgID: string, limit = 10) {
  return db
    .query(
      `select id, amount_micros as amountMicros, reason, time_created as timeCreated
       from console_reload_event where org_id = ? order by time_created desc limit ?`,
    )
    .all(orgID, limit) as Array<{ id: string; amountMicros: number; reason: string; timeCreated: number }>
}

/**
 * Tops up when the balance falls under the threshold. At most one refill per hour so a
 * burst of synced days cannot drain a card.
 */
export function maybeReload(db: Database, orgID: string, now = Date.now()): number {
  const reload = getReload(db, orgID)
  if (!reload.enabled || reload.amountMicros <= 0) return 0
  if (reload.timeLast && now - reload.timeLast < 3_600_000) return 0
  const balance = creditBalance(db, orgID).totalMicros
  if (balance > reload.thresholdMicros) return 0
  addCredit(db, {
    id: randomUUID(),
    orgID,
    name: "Auto reload",
    kind: "one_time",
    amountMicros: reload.amountMicros,
  })
  db.query(`update console_reload set time_last = ? where org_id = ?`).run(now, orgID)
  db.query(
    `insert into console_reload_event (id, org_id, amount_micros, reason, time_created) values (?, ?, ?, ?, ?)`,
  ).run(randomUUID(), orgID, reload.amountMicros, "balance below threshold", now)
  return reload.amountMicros
}

/* Audit ------------------------------------------------------------------ */

export function addAudit(db: Database, input: { orgID: string; memberID?: string | null; action: string; detail?: string }): void {
  db.query(
    `insert into console_audit (id, org_id, member_id, action, detail, time_created) values (?, ?, ?, ?, ?, ?)`,
  ).run(randomUUID(), input.orgID, input.memberID ?? null, input.action, input.detail ?? "", Date.now())
}

export function listAudit(db: Database, orgID: string, limit = 20) {
  return db
    .query(
      `select a.id, a.action, a.detail, a.time_created as timeCreated, m.handle as memberHandle
       from console_audit a left join console_member m on m.id = a.member_id
       where a.org_id = ? order by a.time_created desc limit ?`,
    )
    .all(orgID, limit) as Array<{ id: string; action: string; detail: string; timeCreated: number; memberHandle: string | null }>
}

/** Today, the trailing week and the trailing month, the three numbers the overview leads with. */
export function overview(db: Database, orgID: string, now = Date.now()) {
  const today = dayKey(now)
  const week = dayKey(now - 6 * 86_400_000)
  const month = dayKey(now - 29 * 86_400_000)
  return {
    today: usageTotals(db, orgID, today, today),
    week: usageTotals(db, orgID, week, today),
    month: usageTotals(db, orgID, month, today),
    lifetime: usageTotals(db, orgID, "0000-01-01", "9999-12-31"),
    days: usageByDay(db, orgID, month, today),
    models: usageByModel(db, orgID, month, today, 8),
    members: usageByMember(db, orgID, week, today, 8),
    balance: creditBalance(db, orgID),
    caps: evaluateRules(db, orgID, now),
    reload: getReload(db, orgID),
  }
}

export type Overview = ReturnType<typeof overview>
