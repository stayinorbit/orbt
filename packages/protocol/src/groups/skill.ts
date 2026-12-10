import { Skill } from "@opencode/schema/skill"
import { Location } from "@opencode/schema/location"
import { SkillNotFoundError } from "@opencode/protocol/errors"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"
import { HttpApiSchema } from "effect/http-api"
import { LocationQuery, locationQueryOpenApi } from "./location.js"

export const SkillGroup = HttpApiGroup.make("server.skill")
  .add(
    HttpApiEndpoint.get("skill.list", "/api/skill", {
      query: LocationQuery,
      success: Location.response(Schema.Array(Skill.Info)),
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "skill.list",
          summary: "List skills",
          description: "Retrieve currently registered skills.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.delete("skill.remove", "/api/experimental/skill/:skillID", {
      params: { skillID: Skill.ID },
      query: LocationQuery,
      success: HttpApiSchema.NoContent,
      error: SkillNotFoundError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "experimental.skill.remove",
          summary: "Remove skill",
          description:
            "Delete a skill's files from disk. Skills a plugin provides in memory cannot be removed, and a skill pulled from a configured source returns on the next pull.",
        }),
      ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "skill",
      description: "Experimental skill routes.",
    }),
  )
