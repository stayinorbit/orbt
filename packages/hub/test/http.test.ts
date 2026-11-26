import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { gunzipSync } from "node:zlib"
import { mkdtemp } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { sign } from "../src/auth"

const origin = "http://hub.test"
const password = "correct horse battery"

let route: (request: Request) => Promise<Response>
let directory = ""
let counter = 0
let alice = ""
let modal = ""
let token = ""
const sandbox = () => `10.1.0.${++counter}`

beforeAll(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "orbt-hub-http-"))
  process.env.ORBT_HUB_DATA = directory
  process.env.ORBT_HUB_SECRET = "test-secret"
  process.env.ORBT_HUB_BASE = ""
  delete process.env.ORBT_HUB_INVITE
  route = (await import("../src/index")).route
})

afterAll(async () => {
  // Keep the temp directory: SQLite may still hold the file on Windows.
})

describe("accounts", () => {
  test("registering signs the account in and pages are not cacheable", async () => {
    const response = await register("alice")
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/")
    alice = cookieOf(response)
    expect(alice).toContain("orbt_hub=")

    const tokens = await route(new Request(`${origin}/tokens`, { headers: { cookie: alice } }))
    expect(tokens.status).toBe(200)
    expect(tokens.headers.get("cache-control")).toBe("no-store")
  })

  test("anonymous pages redirect to login", async () => {
    const response = await route(new Request(`${origin}/tokens`))
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/login")
  })

  test("a handle cannot be registered twice", async () => {
    expect((await register("alice")).status).toBe(409)
  })

  test("short passwords are rejected", async () => {
    const response = await post("/register", new URLSearchParams({ handle: "shorty", password: "short", confirm: "short" }))
    expect(response.status).toBe(400)
    expect(await response.text()).toContain("at least 8 characters")
  })

  test("a wrong password is rejected", async () => {
    expect((await login("alice", "not the password")).status).toBe(401)
  })

  test("registering as another handle cannot impersonate the first", async () => {
    const response = await register("mallory")
    expect(response.status).toBe(303)
    modal = cookieOf(response)
    const tokens = await route(new Request(`${origin}/tokens`, { headers: { cookie: modal } }))
    expect(await tokens.text()).toContain("@mallory")
  })

  test("the right password signs in", async () => {
    const response = await login("alice", password)
    expect(response.status).toBe(303)
    const session = cookieOf(response)
    const tokens = await route(new Request(`${origin}/tokens`, { headers: { cookie: session } }))
    expect(await tokens.text()).toContain("@alice")
  })

  test("an expired session is not accepted", async () => {
    const expired = sign(`alice:${Date.now() - 8 * 24 * 60 * 60 * 1000}`, "test-secret")
    const response = await route(new Request(`${origin}/tokens`, { headers: { cookie: `orbt_hub=${encodeURIComponent(expired)}` } }))
    expect(response.status).toBe(303)
  })

  test("cross-site form posts are refused", async () => {
    const response = await route(
      new Request(`${origin}/tokens`, {
        method: "POST",
        headers: { origin: "http://evil.test", cookie: alice, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ name: "csrf" }).toString(),
      }),
    )
    expect(response.status).toBe(403)
  })
})

describe("tokens", () => {
  test("a token is created and shown once", async () => {
    const response = await post("/tokens", new URLSearchParams({ name: "http test" }), { cookie: alice })
    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toContain("shown once")
    token = /orbt_[A-Za-z0-9_-]{20,}/.exec(body)?.[0] ?? ""
    expect(token.startsWith("orbt_")).toBe(true)

    const list = await route(new Request(`${origin}/tokens`, { headers: { cookie: alice } }))
    expect(await list.text()).not.toContain(token)
  })

  test("a bad token is unauthorized", async () => {
    const response = await publish("orbt_not_a_real_token", newProject("bad"))
    expect(response.status).toBe(401)
  })
})

describe("publishing", () => {
  test("a token publishes a new project", async () => {
    const response = await publish(token, newProject("alice tools"))
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/@alice/alice-tools")

    const page = await route(new Request(`${origin}${response.headers.get("location")}`))
    expect(page.status).toBe(200)
    expect(await page.text()).toContain("alice tools")
  })

  test("publishing to an existing project adds a version on the chosen branch", async () => {
    const response = await publish(
      token,
      version("alice/alice-tools", "main", [{ path: "README.md", body: "# changed\n" }]),
    )
    expect(response.status).toBe(303)
    const history = await route(new Request(`${origin}/@alice/alice-tools/history`))
    const body = await history.text()
    expect(body).toContain(">v2<")
    expect(body).toContain(">v1<")
  })

  test("publishing into someone else's project is refused", async () => {
    const response = await publish(token, version("mallory/does-not-exist", "main", [{ path: "a.md", body: "x" }]))
    expect(response.status).toBe(404)
  })

  test("unsafe upload paths are refused", async () => {
    const response = await publish(token, newProject("evil", [{ path: "../evil.txt", body: "x" }]))
    expect(response.status).toBe(400)
  })
})

describe("archives and compare", () => {
  test("the clone archive is a real gzipped tarball", async () => {
    const response = await route(new Request(`${origin}/@alice/alice-tools/archive/latest.tar.gz`))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/gzip")
    const body = new Uint8Array(await response.arrayBuffer())
    const tar = new TextDecoder().decode(gunzipSync(body))
    expect(tar).toContain("alice-tools-v2/README.md")
    expect(tar).toContain("# changed")
  })

  test("two versions can be compared", async () => {
    const response = await route(new Request(`${origin}/@alice/alice-tools/compare?from=1&to=2`))
    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toContain("README.md")
    expect(body).toContain('class="add"')
  })
})

describe("branches and merge", () => {
  test("a branch is created from a version", async () => {
    const response = await post(
      "/@alice/alice-tools/branches",
      new URLSearchParams({ name: "feature", from: "1" }),
      { cookie: alice },
    )
    expect(response.status).toBe(303)
  })

  test("a conflicting merge offers a choice and resolves it", async () => {
    const feature = await publish(token, version("alice/alice-tools", "feature", [{ path: "README.md", body: "# feature\n" }]))
    expect(feature.status).toBe(303)
    // Main already changed README between v1 and v2, so both sides diverge from v1.
    const review = await route(
      new Request(`${origin}/@alice/alice-tools/merge?from=feature&into=main`, { headers: { cookie: alice } }),
    )
    expect(review.status).toBe(200)
    expect(await review.text()).toContain("both changed")

    const merged = await post(
      "/@alice/alice-tools/merge?from=feature&into=main",
      new URLSearchParams({ source: "README.md" }),
      { cookie: alice },
    )
    expect(merged.status).toBe(303)

    const file = await route(new Request(`${origin}/@alice/alice-tools/v/4/raw?file=README.md`))
    expect(await file.text()).toBe("# feature\n")
  })

  test("merging without a body keeps the target side", async () => {
    const response = await route(
      new Request(`${origin}/@alice/alice-tools/merge?from=feature&into=main`, {
        method: "POST",
        headers: { origin, cookie: alice },
      }),
    )
    expect(response.status).toBe(303)
  })
})

describe("settings", () => {
  test("the settings page is owner-only", async () => {
    expect((await route(new Request(`${origin}/settings`))).status).toBe(303)
    const page = await route(new Request(`${origin}/settings`, { headers: { cookie: alice } }))
    expect(page.status).toBe(200)
    expect(await page.text()).toContain("Change password")
  })

  test("a profile can be updated", async () => {
    const response = await post(
      "/settings",
      new URLSearchParams({ action: "profile", displayName: "Alice Builder", bio: "Builds small tools." }),
      { cookie: alice },
    )
    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toContain("Profile saved.")
    expect(body).toContain("Alice Builder")
  })

  test("a project can be renamed and made private", async () => {
    const response = await post(
      "/@alice/alice-tools/settings",
      new URLSearchParams({ name: "Alice Tools", description: "Small tools.", license: "MIT", visibility: "private" }),
      { cookie: alice },
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toContain("Project saved.")

    expect((await route(new Request(`${origin}/@alice/alice-tools`))).status).toBe(404)
    expect((await route(new Request(`${origin}/@alice/alice-tools`, { headers: { cookie: alice } }))).status).toBe(200)
  })

  test("another account cannot open someone else's project settings", async () => {
    const response = await route(
      new Request(`${origin}/@alice/alice-tools/settings`, { headers: { cookie: modal } }),
    )
    expect(response.status).toBe(404)
  })

  test("a password change needs the current password, then takes effect", async () => {
    const wrong = await post(
      "/settings",
      new URLSearchParams({ action: "password", current: "wrong", next: "a second strong password", confirmPassword: "a second strong password" }),
      { cookie: alice },
    )
    expect(wrong.status).toBe(401)

    const changed = await post(
      "/settings",
      new URLSearchParams({ action: "password", current: password, next: "a second strong password", confirmPassword: "a second strong password" }),
      { cookie: alice },
    )
    expect(changed.status).toBe(200)
    expect(await changed.text()).toContain("Password changed.")
    expect((await login("alice", password)).status).toBe(401)
    expect((await login("alice", "a second strong password")).status).toBe(303)
  })
})

describe("revocation and rate limits", () => {
  test("a revoked token stops working", async () => {
    const page = await route(new Request(`${origin}/tokens`, { headers: { cookie: alice } }))
    const id = /\/tokens\/([a-f0-9-]{36})\/delete/.exec(await page.text())?.[1] ?? ""
    expect(id).not.toBe("")

    const revoked = await post(`/tokens/${id}/delete`, new URLSearchParams(), { cookie: alice })
    expect(revoked.status).toBe(303)

    const response = await publish(token, newProject("after revoke"))
    expect(response.status).toBe(401)
  })

  test("repeated failed logins are rate limited", async () => {
    let last = 0
    for (let attempt = 0; attempt < 21; attempt++) {
      const response = await route(
        new Request(`${origin}/login`, {
          method: "POST",
          headers: { origin, "x-forwarded-for": "10.9.9.9", "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ handle: "nobody", password: "wrong password" }).toString(),
        }),
      )
      last = response.status
    }
    expect(last).toBe(429)
  })
})

async function register(handle: string) {
  return post("/register", new URLSearchParams({ handle, password, confirm: password }))
}

async function login(handle: string, secret: string) {
  return post("/login", new URLSearchParams({ handle, password: secret }))
}

function post(pathname: string, body: URLSearchParams, headers: Record<string, string> = {}) {
  return route(
    new Request(`${origin}${pathname}`, {
      method: "POST",
      headers: {
        origin,
        "x-forwarded-for": sandbox(),
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: body.toString(),
    }),
  )
}

function cookieOf(response: Response): string {
  return response.headers.getSetCookie()[0]?.split(";")[0] ?? ""
}

type Upload = { name?: string; project?: string; branch?: string; files: Array<{ path: string; body: string }> }

function newProject(name: string, files = [{ path: "README.md", body: `# ${name}\n` }]): Upload {
  return { name, files }
}

function version(project: string, branch: string, files: Upload["files"]): Upload {
  return { project, branch, files }
}

async function publish(bearer: string, upload: Upload) {
  const form = new FormData()
  if (upload.project) {
    form.set("branch", upload.branch ?? "main")
    form.set("message", "HTTP test version")
  } else {
    form.set("name", upload.name ?? "Test")
    form.set("description", "Created by the HTTP test suite")
    form.set("message", "HTTP test upload")
  }
  for (const file of upload.files) {
    form.append("paths", file.path)
    form.append("files", new File([file.body], file.path.split("/").pop() ?? "file"))
  }
  return route(
    new Request(`${origin}${upload.project ? `/@${upload.project}/new-version` : "/upload"}`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "x-forwarded-for": sandbox() },
      body: form,
    }),
  )
}
