import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const directory = path.join(os.tmpdir(), `orbt-console-http-${randomUUID()}`)
process.env.ORBT_CONSOLE_DATA = directory
process.env.ORBT_CONSOLE_SECRET = "test-secret"
process.env.ORBT_CONSOLE_HOST = "127.0.0.1"
delete process.env.ORBT_CONSOLE_INVITE

const { handler, orbtConsole } = await import("../src/index")

const base = "http://127.0.0.1:4098"

function form(values: Record<string, string>) {
  return new URLSearchParams(values).toString()
}

function call(pathname: string, init?: RequestInit) {
  return handler(new Request(`${base}${pathname}`, init))
}

function cookieOf(response: Response) {
  return response.headers.get("set-cookie")?.split(";")[0] ?? ""
}

test("sets up a workspace, creates a token, ingests usage and serves the dashboard", async () => {
  try {
    const setup = await call("/setup", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: base },
      body: form({
        orgName: "Acme Labs",
        slug: "acme",
        handle: "nik",
        displayName: "Nik",
        password: "correct-horse",
      }),
    })
    expect(setup.status).toBe(303)
    const cookie = cookieOf(setup)
    expect(cookie.startsWith("orbt_console=")).toBe(true)

    const dashboard = await call("/", { headers: { cookie } })
    expect(dashboard.status).toBe(200)
    expect(await dashboard.text()).toContain("Overview")

    const login = await call("/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: base },
      body: form({ handle: "nik", password: "wrong-password" }),
    })
    expect(login.status).toBe(401)

    const tokenPage = await call("/tokens", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: base, cookie },
      body: form({ name: "workstation", kind: "ingest" }),
    })
    expect(tokenPage.status).toBe(200)
    const token = (await tokenPage.text()).match(/orbt_c_[A-Za-z0-9_-]+/)?.[0]
    expect(token).toBeTruthy()

    const day = new Date().toISOString().slice(0, 10)
    const payload = JSON.stringify({
      source: "orbt",
      device: "test",
      entries: [
        {
          providerID: "anthropic",
          modelID: "claude-sonnet-5.5",
          day,
          calls: 2,
          input: 100,
          output: 50,
          reasoning: 10,
          cacheRead: 20,
          cacheWrite: 5,
          cost: 0.5,
        },
      ],
    })
    const ingest = () =>
      call("/api/v1/usage", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: payload,
      })

    const first = await ingest()
    expect(first.status).toBe(200)
    const firstBody = (await first.json()) as {
      accepted: number
      created: number
      updated: number
      spend: { today: number }
      balance: { totalMicros: number }
      blocked: unknown[]
    }
    expect(firstBody.accepted).toBe(1)
    expect(firstBody.created).toBe(1)
    expect(firstBody.spend.today).toBe(500_000)
    // The starter credit is $5 and the sync drew $0.50 from it.
    expect(firstBody.balance.totalMicros).toBe(4_500_000)
    expect(firstBody.blocked).toEqual([])

    const second = await ingest()
    const secondBody = (await second.json()) as { created: number; updated: number; spend: { today: number } }
    expect(secondBody.created).toBe(0)
    expect(secondBody.updated).toBe(1)
    expect(secondBody.spend.today).toBe(500_000)

    const limits = await call("/api/v1/limits", { headers: { authorization: `Bearer ${token}` } })
    expect(limits.status).toBe(200)
    const limitsBody = (await limits.json()) as { ok: boolean; blocked: unknown[]; spend: { today: number } }
    expect(limitsBody.ok).toBe(true)
    expect(limitsBody.spend.today).toBe(500_000)
    expect(limitsBody.blocked).toEqual([])

    const summary = await call("/api/v1/usage/summary?days=30", {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(summary.status).toBe(200)
    const summaryBody = (await summary.json()) as {
      totals: { costMicros: number; calls: number }
      models: Array<{ providerID: string; modelID: string }>
      members: Array<{ member: string }>
    }
    expect(summaryBody.totals.costMicros).toBe(500_000)
    expect(summaryBody.totals.calls).toBe(2)
    expect(summaryBody.models[0]).toMatchObject({ providerID: "anthropic", modelID: "claude-sonnet-5.5" })
    expect(summaryBody.members[0]?.member).toBe("nik")

    const unauthorized = await call("/api/v1/limits")
    expect(unauthorized.status).toBe(401)

    const usage = await call("/usage", { headers: { cookie } })
    expect(usage.status).toBe(200)
    expect(await usage.text()).toContain("claude-sonnet-5.5")

    const spendCap = await call("/rules", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: base, cookie },
      body: form({ name: "Daily cap", scope: "org", period: "day", target: "", limit: "0.10" }),
    })
    expect(spendCap.status).toBe(303)

    const credit = await call("/credits", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: base, cookie },
      body: form({ name: "Launch pool", amount: "10", kind: "one_time" }),
    })
    expect(credit.status).toBe(303)

    for (const page of ["/members", "/credits", "/rules", "/settings"]) {
      const rendered = await call(page, { headers: { cookie } })
      expect(rendered.status).toBe(200)
    }

    const capped = await ingest()
    const cappedBody = (await capped.json()) as {
      blocked: Array<{ name: string; exceeded: boolean }>
    }
    expect(cappedBody.blocked).toHaveLength(1)
    expect(cappedBody.blocked[0]).toMatchObject({ name: "Daily cap", exceeded: true })
  } finally {
    orbtConsole.db.close()
    await rm(directory, { recursive: true, force: true })
  }
})
