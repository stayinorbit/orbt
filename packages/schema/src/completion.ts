export * as Completion from "./completion.js"

import { Schema } from "effect"
import { Model } from "./model.js"
import { optional, statics } from "./schema.js"
import { ascending } from "./identifier.js"

export const ID = Schema.String.pipe(
  Schema.brand("Completion.ID"),
  Schema.annotate({ identifier: "Completion.ID" }),
  Schema.check(Schema.isStartingWith("cmp_")),
  statics((schema) => ({ create: () => schema.make("cmp_" + ascending()) })),
)
export type ID = typeof ID.Type

export interface Request extends Schema.Schema.Type<typeof Request> {}
export const Request = Schema.Struct({
  path: Schema.String.check(Schema.isMaxLength(1024)),
  language: Schema.String.check(Schema.isMaxLength(64)),
  prefix: Schema.String.check(Schema.isMaxLength(1500)),
  suffix: Schema.String.check(Schema.isMaxLength(500)),
  model: Model.Ref.pipe(optional),
}).annotate({ identifier: "Completion.Request" })

export interface Response extends Schema.Schema.Type<typeof Response> {}
export const Response = Schema.Struct({
  text: Schema.String,
}).annotate({ identifier: "Completion.Response" })

export interface HistoryEntry extends Schema.Schema.Type<typeof HistoryEntry> {}
export const HistoryEntry = Schema.Struct({
  id: ID,
  created: Schema.Finite.annotate({ description: "Request time in milliseconds since the Unix epoch" }),
  path: Schema.String,
  language: Schema.String,
  model: Model.Ref.pipe(optional),
  prompt: Schema.String,
  text: optional(Schema.String),
  error: optional(Schema.String),
}).annotate({ identifier: "Completion.HistoryEntry" })
