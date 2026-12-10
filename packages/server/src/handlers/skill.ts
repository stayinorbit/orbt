import path from "node:path"
import { Skill } from "@opencode/core/skill"
import { InvalidRequestError, SkillNotFoundError } from "@opencode/protocol/errors"
import { FSUtil } from "@opencode/util/fs-util"
import { Effect } from "effect"
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api"
import { Api } from "../api"
import { response } from "../location"

export const SkillHandler = HttpApiBuilder.group(Api, "server.skill", (handlers) =>
  handlers
    .handle("skill.list", () => response(Skill.Service.use((skill) => skill.list())))
    .handle(
      "skill.remove",
      Effect.fn(function* (ctx) {
        const skills = yield* Skill.Service
        const skill = yield* skills.get(ctx.params.skillID)
        const target = skill && removable(skill)
        if (!skill || !target)
          return yield* new SkillNotFoundError({
            skill: ctx.params.skillID,
            message: `Skill "${ctx.params.skillID}" is not a skill on disk, so there is nothing to delete`,
          })
        const fs = yield* FSUtil.Service
        // The config skill plugin watches the source folders; it rescans and drops the skill once the files go.
        yield* fs.remove(target.path, { recursive: target.recursive, force: true }).pipe(
          Effect.mapError(
            (cause) =>
              new InvalidRequestError({
                message: `Could not delete the skill's files: ${cause.message}`,
                field: "skillID",
              }),
          ),
        )
        return HttpApiSchema.NoContent.make()
      }),
    ),
)

/**
 * What deleting a skill removes. A skill directory is named after the skill and holds its SKILL.md; a skill written as
 * one file is that file. Anything else (a file inside a shared directory, or an embedded skill) is left alone.
 */
function removable(skill: Skill.Info) {
  if (Skill.isUri(skill.path)) return undefined

  const file = path.resolve(skill.path)
  const directory = path.dirname(file)

  if (path.basename(file) === "SKILL.md" && path.basename(directory) === skill.id)
    return { path: directory, recursive: true }

  return { path: file, recursive: false }
}
