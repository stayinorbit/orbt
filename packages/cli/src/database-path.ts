import path from "node:path"
import { ORBT_CHANNEL } from "./version"

export function databasePath(data: string) {
  const filename =
    process.env.ORBT_DB ??
    (["latest", "dev", "beta", "next", "prod"].includes(ORBT_CHANNEL) ||
    process.env.ORBT_DISABLE_CHANNEL_DB === "1" ||
    process.env.ORBT_DISABLE_CHANNEL_DB === "true"
      ? "opencode.db"
      : `opencode-${ORBT_CHANNEL.replace(/[^a-zA-Z0-9._-]/g, "-")}.db`)
  return filename === ":memory:" ? filename : path.resolve(data, filename)
}
