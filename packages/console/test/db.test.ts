import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  addCredit,
  applyRecurringGrants,
  createMember,
  createOrg,
  createRule,
  createToken,
  creditBalance,
  deductCredits,
  evaluateRules,
  findToken,
  getOrg,
  maybeReload,
  openDatabase,
  overview,
  recordUsage,
  setReload,
  usageByDay,
  usageByMember,
  usageByModel,
  usageTotals,
  type UsageInput,
} from "../src/db"
import { dayKey, nextMonth, toMicros } from "../src/format"

async function setup() {
  const directory = path.join(os.tmpdir(), `orbt-console-${randomUUID()}`)
  const db = openDatabase(path.join(directory, "console.db"))
  const org = createOrg(db, { id: randomUUID(), slug: "acme", name: "Acme Labs" })
  const owner = createMember(db, {
    id: randomUUID(),
    orgID: org.id,
    handle: "nik",
    displayName: "Nik",
    role: "owner",
  })
  return { db, org, owner, directory }
}

function usage(orgID: string, overrides: Partial<UsageInput> = {}): UsageInput {
  const now = Date.now()
  return {
    eventID: randomUUID(),
    orgID,
    member: "nik",
    projectID: null,
    sessionID: null,
    providerID: "anthropic",
    modelID: "claude-sonnet-5.5",
    variant: null,
    calls: 2,
    input: 100,
    output: 50,
    reasoning: 10,
    cacheRead: 20,
    cacheWrite: 5,
    costMicros: toMicros(0.25),
    source: "orbt",
    device: "test",
    day: dayKey(now),
    time: now,
    ...overrides,
  }
}

test("records usage idempotently and aggregates it by day, model and member", async () => {
  const { db, org, directory } = await setup()
  try {
    const entry = usage(org.id)
    expect(recordUsage(db, entry)).toBe(true)
    // The same event id updates the same row instead of double counting.
    expect(recordUsage(db, { ...entry, calls: 3, costMicros: toMicros(0.3) })).toBe(false)

    const totals = usageTotals(db, org.id, dayKey(Date.now() - 86_400_000), dayKey(Date.now()))
    expect(totals.costMicros).toBe(toMicros(0.3))
    expect(totals.calls).toBe(3)
    expect(totals.tokens.input).toBe(100)
    expect(totals.members).toBe(1)

    expect(usageByDay(db, org.id, dayKey(Date.now()), dayKey(Date.now()))).toHaveLength(1)
    expect(usageByModel(db, org.id, dayKey(Date.now()), dayKey(Date.now()))[0]?.modelID).toBe("claude-sonnet-5.5")
    expect(usageByMember(db, org.id, dayKey(Date.now()), dayKey(Date.now()))[0]?.member).toBe("nik")

    // A different day is a different row.
    const yesterday = Date.now() - 86_400_000
    recordUsage(db, usage(org.id, { eventID: randomUUID(), day: dayKey(yesterday), costMicros: toMicros(0.1) }))
    expect(overview(db, org.id).month.costMicros).toBe(toMicros(0.4))
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("draws credit lots oldest first and tops up when auto reload is on", async () => {
  const { db, org, directory } = await setup()
  try {
    addCredit(db, { id: randomUUID(), orgID: org.id, name: "Launch", kind: "one_time", amountMicros: toMicros(1) })
    addCredit(db, { id: randomUUID(), orgID: org.id, name: "Monthly", kind: "recurring", amountMicros: toMicros(2) })
    expect(creditBalance(db, org.id).totalMicros).toBe(toMicros(3))

    // Oldest lot (the one-time pool) is spent first.
    expect(deductCredits(db, org.id, toMicros(1.5))).toBe(0)
    expect(creditBalance(db, org.id).totalMicros).toBe(toMicros(1.5))

    // A recurring lot refills when its reset time has passed.
    db.query(`update console_credit set remaining_micros = 0, time_resets = ? where kind = 'recurring'`).run(
      Date.now() - 1_000,
    )
    applyRecurringGrants(db, org.id)
    expect(creditBalance(db, org.id).totalMicros).toBe(toMicros(2))

    setReload(db, org.id, { enabled: true, thresholdMicros: toMicros(5), amountMicros: toMicros(10) })
    const now = Date.now()
    expect(maybeReload(db, org.id, now)).toBe(toMicros(10))
    // At most one refill per hour.
    expect(maybeReload(db, org.id, now + 1_000)).toBe(0)
    expect(creditBalance(db, org.id).totalMicros).toBe(toMicros(12))
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("evaluates spend rules against the current period", async () => {
  const { db, org, directory } = await setup()
  try {
    createRule(db, {
      id: randomUUID(),
      orgID: org.id,
      name: "Daily workspace cap",
      scope: "org",
      target: "",
      limitMicros: toMicros(1),
      period: "day",
    })
    createRule(db, {
      id: randomUUID(),
      orgID: org.id,
      name: "Member cap",
      scope: "member",
      target: "nik",
      limitMicros: toMicros(5),
      period: "month",
    })
    recordUsage(db, usage(org.id, { costMicros: toMicros(2) }))

    const caps = evaluateRules(db, org.id)
    const daily = caps.find((cap) => cap.name === "Daily workspace cap")!
    expect(daily.spentMicros).toBe(toMicros(2))
    expect(daily.exceeded).toBe(true)
    expect(caps.find((cap) => cap.name === "Member cap")?.exceeded).toBe(false)
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("stores only a token hash and resolves it back to its owner", async () => {
  const { db, org, owner, directory } = await setup()
  try {
    const token = { id: randomUUID(), hash: "hash-value", prefix: "orbt_c_abc" }
    createToken(db, {
      id: token.id,
      orgID: org.id,
      memberID: owner.id,
      name: "workstation",
      hash: token.hash,
      prefix: token.prefix,
      kind: "ingest",
    })
    const found = findToken(db, token.hash)
    expect(found?.orgID).toBe(org.id)
    expect(found?.memberID).toBe(owner.id)
    expect(getOrg(db, org.id)?.slug).toBe("acme")
    expect(nextMonth(Date.now())).toBeGreaterThan(Date.now())
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})
