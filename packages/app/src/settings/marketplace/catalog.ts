import { Schema } from "effect"

/** The site the registry is published on. A development build talks to the local site so both can be tried together. */
export const siteUrl =
  import.meta.env.VITE_ORBT_SITE_URL ?? (import.meta.env.DEV ? "http://localhost:3001" : "https://orbt.dev")

export const catalogUrl = `${siteUrl}/plugins.json`

/** One listing in the registry, as the site publishes it at /plugins.json. */
export const CatalogPlugin = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  summary: Schema.String,
  description: Schema.optionalKey(Schema.String),
  package: Schema.String,
  version: Schema.String,
  publisher: Schema.String,
  categories: Schema.Array(Schema.String),
  homepage: Schema.optionalKey(Schema.String),
  repository: Schema.optionalKey(Schema.String),
  icon: Schema.optionalKey(Schema.String),
  os: Schema.optionalKey(Schema.Array(Schema.Literals(["macos", "windows", "linux"]))),
  permissions: Schema.optionalKey(
    Schema.Struct({
      network: Schema.optionalKey(Schema.Array(Schema.String)),
      filesystem: Schema.optionalKey(Schema.Boolean),
      shell: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  featured: Schema.optionalKey(Schema.Boolean),
  publishedAt: Schema.optionalKey(Schema.String),
})

export type CatalogPlugin = typeof CatalogPlugin.Type

const Catalog = Schema.Struct({ plugins: Schema.Array(CatalogPlugin) })

/** Reads the published registry. A listing that does not match the schema fails the whole read. */
export async function fetchCatalog(signal: AbortSignal) {
  const response = await fetch(catalogUrl, { headers: { accept: "application/json" }, signal })

  if (!response.ok) throw new Error(`Plugin registry request failed (${response.status})`)

  return Schema.decodeUnknownSync(Catalog)(await response.json()).plugins
}

/** The spec `plugin add` installs: the package pinned to the published version. */
export function installSpec(plugin: CatalogPlugin) {
  return `${plugin.package}@${plugin.version}`
}
