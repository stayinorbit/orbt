import { z } from "zod"

const identifier = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and hyphens")

/** One plugin a user can install from Settings > Extensions > Marketplace. */
export const pluginEntry = z.object({
  /** The stable listing id. It never changes when the npm package does. */
  id: identifier,
  /** The name on the card. */
  name: z.string().min(1).max(80),
  /** One line under the name. */
  summary: z.string().min(1).max(200),
  /** The detail copy. */
  description: z.string().max(4000).optional(),
  /** The npm package the install runs. */
  package: z.string().min(1).max(200),
  /** The exact version to pin. */
  version: z.string().min(1).max(64),
  /** Who publishes it. */
  publisher: z.string().min(1).max(80),
  /** Browsing categories. */
  categories: z.array(z.string().min(1).max(40)).max(6).default([]),
  homepage: z.url().max(500).optional(),
  repository: z.url().max(500).optional(),
  /** An absolute URL or a data URI. */
  icon: z.string().max(2000).optional(),
  os: z.array(z.enum(["macos", "windows", "linux"])).max(3).optional(),
  /** What the plugin declares it touches. A disclosure, not a sandbox. */
  permissions: z
    .object({
      network: z.array(z.string().min(1).max(200)).max(50).optional(),
      filesystem: z.boolean().optional(),
      shell: z.boolean().optional(),
    })
    .optional(),
  /** Shown in the featured row. */
  featured: z.boolean().optional(),
  publishedAt: z.string().max(40).optional(),
})

export type PluginEntry = z.infer<typeof pluginEntry>

export const registry = z.object({ plugins: z.array(pluginEntry).max(500) })

export type Registry = z.infer<typeof registry>
