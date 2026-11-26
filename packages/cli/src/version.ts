import { Option, Schema } from "effect"

declare const ORBT_VERSION: string
declare const ORBT_CHANNEL: string
declare const ORBT_ARTIFACT: string
declare const ORBT_RELEASE_HIGHLIGHTS: string

const version = typeof ORBT_VERSION === "string" ? ORBT_VERSION : "local"
const channel = typeof ORBT_CHANNEL === "string" ? ORBT_CHANNEL : "local"
const artifact = typeof ORBT_ARTIFACT === "string" ? ORBT_ARTIFACT : "cli"
// Stable release builds embed the release notes' Highlights; every other build has none.
const highlights =
  typeof ORBT_RELEASE_HIGHLIGHTS === "string"
    ? Option.getOrElse(
        Schema.decodeUnknownOption(
          Schema.fromJsonString(Schema.Array(Schema.Struct({ title: Schema.String, body: Schema.String }))),
        )(ORBT_RELEASE_HIGHLIGHTS),
        () => [],
      )
    : []

export {
  version as ORBT_VERSION,
  channel as ORBT_CHANNEL,
  artifact as ORBT_ARTIFACT,
  highlights as ORBT_HIGHLIGHTS,
}
export const ORBT_LOCAL = channel === "local"
