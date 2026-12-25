export * as CompletionHistory from "./completion-history.js"

import { Completion } from "@opencode/schema/completion"
import { makeGlobalNode } from "@opencode/util/effect/app-node"
import { Context, Effect, Layer, Option, Schema, Semaphore } from "effect"
import { KV } from "./kv.js"

export const LIMIT = 50
const KEY = "completion.history"
const History = Schema.Array(Completion.HistoryEntry)

export interface Interface {
  readonly record: (entry: Completion.HistoryEntry) => Effect.Effect<void>
  readonly list: () => Effect.Effect<readonly Completion.HistoryEntry[]>
  readonly clear: () => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/CompletionHistory") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const kv = yield* KV.Service
    const lock = Semaphore.makeUnsafe(1)
    const decode = Schema.decodeUnknownOption(History)
    const encode = Schema.encodeSync(History)

    const read = Effect.fnUntraced(function* () {
      return Option.getOrElse(decode(yield* kv.get(KEY)), () => [] as readonly Completion.HistoryEntry[])
    })

    const record = Effect.fn("CompletionHistory.record")(function* (entry: Completion.HistoryEntry) {
      yield* lock.withPermit(
        Effect.gen(function* () {
          const current = yield* read()
          yield* kv.set(KEY, encode([entry, ...current].slice(0, LIMIT)))
        }),
      )
    })

    const list = Effect.fn("CompletionHistory.list")(() => read())
    const clear = Effect.fn("CompletionHistory.clear")(() => lock.withPermit(kv.remove(KEY)))

    return Service.of({ record, list, clear })
  }),
)

export const node = makeGlobalNode({ service: Service, layer, deps: [KV.node] })
