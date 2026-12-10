import { Schema } from "effect"
import { siteUrl } from "@/settings/marketplace/catalog"

export const skillsCatalogUrl = `${siteUrl}/skills.json`

/** One skill listing, as the site publishes it at /skills.json. */
export const CatalogSkill = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  summary: Schema.String,
  description: Schema.optionalKey(Schema.String),
  version: Schema.String,
  publisher: Schema.String,
  categories: Schema.Array(Schema.String),
  /** The skill directory on the site: it holds index.json and the skill's files. */
  source: Schema.String,
})

export type CatalogSkill = typeof CatalogSkill.Type

const Catalog = Schema.Struct({ skills: Schema.Array(CatalogSkill) })

/** Reads the published skill registry. A listing that does not match the schema fails the whole read. */
export async function fetchSkills(signal: AbortSignal) {
  const response = await fetch(skillsCatalogUrl, { headers: { accept: "application/json" }, signal })

  if (!response.ok) throw new Error(`Skill registry request failed (${response.status})`)

  return Schema.decodeUnknownSync(Catalog)(await response.json()).skills
}

/** The absolute source URL a skill is pulled from; the server downloads it once configured. */
export function skillSource(skill: CatalogSkill) {
  return new URL(skill.source, siteUrl).href
}
