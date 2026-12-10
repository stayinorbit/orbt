import { z } from "zod"
import raw from "../../data/skills.json?raw"

const identifier = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and hyphens")

/** One skill a user can install from the Marketplace. */
export const skillEntry = z.object({
  /** The stable listing id, which is also the skill's own id. */
  id: identifier,
  /** The name on the card. */
  name: z.string().min(1).max(80),
  /** One line under the name. */
  summary: z.string().min(1).max(200),
  /** The detail copy. */
  description: z.string().max(4000).optional(),
  /** The published skill version. */
  version: z.string().min(1).max(64),
  /** Who publishes it. */
  publisher: z.string().min(1).max(80),
  /** Browsing categories. */
  categories: z.array(z.string().min(1).max(40)).max(6).default([]),
  /** The skill directory on this site: it holds index.json and the skill's files. */
  source: z.string().regex(/^\/skills\/[a-z0-9-]+\/$/, "use a site path such as /skills/code-coach/"),
})

export type SkillEntry = z.infer<typeof skillEntry>

export const registry = z.object({ skills: z.array(skillEntry).max(500) })

/** The skill registry bundled at build time. */
export function snapshot(): SkillEntry[] {
  return registry.parse(JSON.parse(raw)).skills
}
