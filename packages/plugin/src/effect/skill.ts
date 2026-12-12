import type { SkillApi } from "@opencode/client/effect/api"
import { Skill } from "@opencode/schema/skill"
import type { Effect, Types } from "effect"
import type { Transform } from "./registration.js"

export interface SkillEditor {
  list(): readonly Types.DeepMutable<Skill.Info>[]
  get(id: string): Types.DeepMutable<Skill.Info> | undefined
  add(skill: Skill.Info): void
  update(id: string, update: (skill: Types.DeepMutable<Skill.Info>) => void): void
  remove(id: string): void
}

/**
 * The skill domain a plugin sees. The server's HTTP-only `remove` (a deprecated alias of
 * `experimental.skill.remove`) is left out: a plugin edits skills in memory through `transform`, while deleting the
 * files on disk stays a user action.
 */
export interface SkillDomain extends Omit<SkillApi<unknown>, "remove"> {
  readonly transform: Transform<SkillEditor>
  readonly reload: () => Effect.Effect<void>
}
