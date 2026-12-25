import fs from "node:fs/promises"
import path from "node:path"
import { expect } from "bun:test"
import { CompletionHistory } from "@opencode/core/completion-history"
import { Config } from "@opencode/core/config"
import { Generate } from "@opencode/core/generate"
import { Completion } from "@opencode/schema/completion"
import { makeLocationNode } from "@opencode/util/effect/app-node"
import { Effect, Layer, Predicate } from "effect"
import { tmpdir } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { ServerFetch } from "../src/fetch"

const generate = makeLocationNode({
  service: Generate.Service,
  layer: Layer.effect(
    Generate.Service,
    Effect.gen(function* () {
      const config = yield* Config.Service
      const history = yield* CompletionHistory.Service
      return Generate.Service.of({
        text: () =>
          config.entries().pipe(
            Effect.map((entries) =>
              JSON.stringify({
                model: Config.latest(entries, "model"),
              }),
            ),
          ),
        complete: (input) =>
          Effect.gen(function* () {
            const text = JSON.stringify(input)
            yield* history.record({
              id: Completion.ID.create(),
              created: 1_700_000_000_000,
              path: input.path,
              language: input.language,
              prompt: `prompt:${input.path}`,
              text,
            })
            return text
          }),
        image: () => Effect.die("unused"),
        decisions: () => Effect.die("unused"),
      })
    }),
  ),
  deps: [Config.node, CompletionHistory.node],
})

it.live("uses base configuration without depending on process.cwd()", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("opencode-generate-endpoint-")))
    const global = path.join(tmp.path, "global")
    const project = path.join(tmp.path, "project")
    yield* Effect.promise(() => Promise.all([fs.mkdir(global), fs.mkdir(project)]))
    yield* Effect.promise(() =>
      Promise.all([
        fs.writeFile(path.join(global, "orbt.json"), JSON.stringify({ model: "base/default" })),
        fs.writeFile(path.join(project, "orbt.json"), JSON.stringify({ model: "project/default" })),
      ]),
    )
    const handler = yield* ServerFetch.make(
      {
        database: { path: ":memory:" },
        config: { directory: global },
        fs: { filewatcher: false },
        models: { fetch: false },
      },
      { overrides: [Generate.node.replace(generate)] },
    )

    expect(global).not.toBe(process.cwd())
    expect(yield* request(handler, new URL("http://opencode.local/api/experimental/generate/text"))).toEqual({
      model: { providerID: "base", model: "default" },
    })

    const legacy = new URL("http://opencode.local/api/experimental/generate/text")
    legacy.searchParams.set("location[directory]", project)
    expect(yield* request(handler, legacy)).toEqual({
      model: { providerID: "base", model: "default" },
    })

    const deprecatedPath = new URL("http://opencode.local/api/experimental/generate")
    expect(yield* request(handler, deprecatedPath)).toEqual({
      model: { providerID: "base", model: "default" },
    })
  }),
)

it.live("completes code through the experimental completion route", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("opencode-completion-")))
    const handler = yield* ServerFetch.make(
      {
        database: { path: ":memory:" },
        config: { directory: tmp.path },
        fs: { filewatcher: false },
        models: { fetch: false },
      },
      { overrides: [Generate.node.replace(generate)] },
    )
    const payload = { path: "src/a.ts", language: "typescript", prefix: "const a = ", suffix: "\n" }
    const response = yield* Effect.promise(() =>
      handler(
        new Request("http://opencode.local/api/experimental/completion", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }),
      ),
    )
    expect(response.status).toBe(200)
    const body: unknown = yield* Effect.promise(() => response.json())
    if (!Predicate.isObject(body) || !Predicate.isObject(body.data) || typeof body.data.text !== "string")
      throw new Error("Expected a completion response")
    expect(JSON.parse(body.data.text)).toEqual(payload)

    const historyURL = "http://opencode.local/api/experimental/completion/history"
    const listed = yield* Effect.promise(() => handler(new Request(historyURL)))
    expect(listed.status).toBe(200)
    const listedBody: unknown = yield* Effect.promise(() => listed.json())
    if (!Predicate.isObject(listedBody) || !Array.isArray(listedBody.data))
      throw new Error("Expected a completion history response")
    expect(listedBody.data).toHaveLength(1)
    expect(listedBody.data[0]).toMatchObject({
      path: payload.path,
      language: payload.language,
      prompt: `prompt:${payload.path}`,
      text: JSON.stringify(payload),
    })

    const cleared = yield* Effect.promise(() => handler(new Request(historyURL, { method: "DELETE" })))
    expect(cleared.status).toBe(204)
    const empty = yield* Effect.promise(() => handler(new Request(historyURL)))
    expect(empty.status).toBe(200)
    expect(yield* Effect.promise(() => empty.json())).toEqual({ data: [] })
  }),
)

it.live("rejects unknown image and decision models and duplicate question names", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("opencode-generate-media-")))
    const handler = yield* ServerFetch.make({
      database: { path: ":memory:" },
      config: { directory: tmp.path },
      fs: { filewatcher: false },
      models: { fetch: false },
    })
    const model = { providerID: "nowhere", id: "nothing" }
    const question = { type: "predicate", name: "refund", instructions: "Is this a refund request?" }
    const post = (path: string, body: unknown) =>
      Effect.promise(() =>
        handler(
          new Request(`http://opencode.local/api/experimental/generate/${path}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        ),
      )
    for (const [path, body] of [
      ["image", { model, prompt: "a red square" }],
      ["decisions", { model, input: [{ type: "text", text: "I was charged twice." }], questions: [question] }],
    ] as const) {
      const response = yield* post(path, body)
      expect(response.status).toBe(404)
      expect(yield* Effect.promise(() => response.json())).toMatchObject({ _tag: "ModelNotFoundError" })
    }
    const duplicate = yield* post("decisions", { model, input: [], questions: [question, question] })
    expect(duplicate.status).toBe(400)
  }),
)

function request(handler: (request: Request) => Promise<Response>, url: URL) {
  return Effect.promise(() =>
    handler(
      new Request(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "hello" }),
      }),
    ).then(async (response) => {
      expect(response.status).toBe(200)
      const body: unknown = await response.json()
      if (!Predicate.isObject(body) || !Predicate.isObject(body.data) || typeof body.data.text !== "string")
        throw new Error("Expected a generate response")
      const result: unknown = JSON.parse(body.data.text)
      return result
    }),
  )
}
