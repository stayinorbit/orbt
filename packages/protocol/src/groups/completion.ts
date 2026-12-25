import { Completion } from "@opencode/schema/completion"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiSchema, OpenApi } from "effect/http-api"
import {
  InvalidRequestError,
  LocationNotFoundError,
  ModelNotFoundError,
  ProviderNotFoundError,
  ProviderRequestError,
  ServiceUnavailableError,
  UnsupportedModelError,
} from "../errors.js"

export const CompletionEndpoint = HttpApiEndpoint.post("completion", "/api/experimental/completion", {
  payload: Completion.Request,
  success: Schema.Struct({ data: Completion.Response }),
  error: [
    InvalidRequestError,
    ProviderNotFoundError,
    ModelNotFoundError,
    UnsupportedModelError,
    ProviderRequestError,
    ServiceUnavailableError,
    LocationNotFoundError,
  ],
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.completion",
    summary: "Complete code",
    description:
      "Continue code at the caret of a file using a chat model with the server's base configuration and return only insertable completion text. Each request is recorded in completion history.",
  }),
)

export const CompletionHistoryEndpoints = [
  HttpApiEndpoint.get("completionHistory.list", "/api/experimental/completion/history", {
    success: Schema.Struct({ data: Schema.Array(Completion.HistoryEntry) }),
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.completionHistory.list",
      summary: "List completion history",
      description:
        "List recent code-completion requests, newest first, including their prompts, replies, and errors. Experimental: may change without compatibility guarantees.",
    }),
  ),
  HttpApiEndpoint.delete("completionHistory.clear", "/api/experimental/completion/history", {
    success: HttpApiSchema.NoContent,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.completionHistory.clear",
      summary: "Clear completion history",
      description:
        "Delete all stored code-completion requests and replies. Experimental: may change without compatibility guarantees.",
    }),
  ),
] as const
