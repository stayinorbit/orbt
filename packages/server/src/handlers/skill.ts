import { Skill } from "@opencode/core/skill"
import { InvalidRequestError, SkillNotFoundError } from "@opencode/protocol/errors"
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
        yield* skills.remove(ctx.params.skillID).pipe(
          Effect.catchTags({
            "Skill.NotFoundError": () =>
              Effect.fail(
                new SkillNotFoundError({
                  skill: ctx.params.skillID,
                  message: `Skill "${ctx.params.skillID}" is not loaded, so there is nothing to delete`,
                }),
              ),
            "Skill.NotOnDiskError": () =>
              Effect.fail(
                new SkillNotFoundError({
                  skill: ctx.params.skillID,
                  message: `Skill "${ctx.params.skillID}" is not a skill this machine wrote to disk, so there are no files to delete`,
                }),
              ),
            FileSystemError: (error) =>
              Effect.fail(
                new InvalidRequestError({ message: `Could not delete the skill's files: ${error.message}`, field: "skillID" }),
              ),
          }),
        )
        return HttpApiSchema.NoContent.make()
      }),
    ),
)
