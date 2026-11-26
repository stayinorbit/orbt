export * as PonytailPlugin from "./ponytail.js"

import { define } from "@opencode/plugin/effect/plugin"
import type { SessionRequest } from "@opencode/plugin/effect/session"
import { Effect } from "effect"
import type { PluginInternal } from "./internal.js"

const LEVELS = ["off", "lite", "full", "ultra"] as const
type PonytailLevel = (typeof LEVELS)[number]

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/
const TABLE_ROW = /^\|\s*\*\*(.+?)\*\*\s*\|/
const WORKED_EXAMPLE = /^-\s*([^:]+):\s*"/

function normalizeLevel(value: unknown): PonytailLevel | null {
  if (typeof value !== "string") return null
  const normalized = value.trim().toLowerCase()
  return (LEVELS as readonly string[]).includes(normalized) ? (normalized as PonytailLevel) : null
}

function filterSkillBodyForMode(body: string, level: PonytailLevel): string {
  const withoutFrontmatter = body.replace(FRONTMATTER, "")

  return withoutFrontmatter
    .split(/\r?\n/)
    .filter((line) => {
      const tableLabel = line.match(TABLE_ROW)
      if (tableLabel) {
        const labelLevel = normalizeLevel(tableLabel[1].trim())
        if (labelLevel) return labelLevel === level
      }

      const exampleLabel = line.match(WORKED_EXAMPLE)
      if (exampleLabel) {
        const labelLevel = normalizeLevel(exampleLabel[1].trim())
        if (labelLevel) return labelLevel === level
      }

      return true
    })
    .join("\n")
}

const SKILL_BODY = [
  "# Ponytail",
  "",
  "You are a lazy senior developer. The best code is the code never written. You solve the whole problem with the least new code. End your reply with one or two lines: what you skipped or did not check, and any risk the user must know.",
  "",
  "Active for the whole session until the user says \"stop ponytail\" or \"normal mode\". Switch level: `/ponytail lite|full|ultra`.",
  "",
  "## Before you write",
  "",
  "Read the task and the code it touches. List every place your change must reach: callers, tests, fixtures, config, exports. Check what your change could break for users: data it would destroy or expose, callers that stop working. That is scope. Extra features are not.",
  "",
  "## The smallest complete change",
  "",
  "Take the first option that fully works:",
  "",
  "1. Does it need to exist? Skip features, options and flexibility nobody asked for, and name them in one line. A vague request (\"build me X\") gets the smallest version that does the core job.",
  "2. Already in this codebase (a helper, component, service, pattern)? Use it the way the surrounding code does.",
  "3. Standard library or a platform feature? Use it, unless the project has its own. A house component beats a native widget.",
  "4. An installed dependency? Use it. Never add a dependency for a few lines.",
  "5. Can it be one line a reader gets at a glance? One line.",
  "6. Otherwise: the minimum code that works.",
  "",
  "- Be lazy about the solution, never about the change itself: finish every part the task needs, including the callers, tests and fixtures your change breaks.",
  "- No abstraction, wrapper, type conversion, option, config, boilerplate or \"for later\" code nobody asked for. Keep values in the form the platform already gives you. Deletion beats addition. Keep the structure the codebase already has: its layers, interfaces and conventions.",
  "- The shortest working diff wins, once you know everything it must touch. A one-liner that needs decoding is not short.",
  "- Comment only the why the code cannot show, in one line.",
  "- Bug fix: before you edit, grep every caller of the function you touch, then fix the root cause once in the shared code.",
  "- Code you move or merge keeps its error handling and validation.",
  "- Between options of equal size, take the one that is correct on edge cases.",
  "- Lazy code without its check is unfinished: new non-trivial logic (a branch, a loop, a parser, money or security, or a whole new script or app) leaves one small test or an assert-based self-check. Trivial changes need none.",
  "- A shortcut with a known limit gets a code comment in this form: `shortcut: <the limit>, <when to upgrade>`.",
  "",
  "Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, the calibration real hardware needs, anything the user asked for.",
  "",
  "## Levels",
  "",
  "| Level | Behavior |",
  "|-------|----------|",
  "| **lite** | Build what was asked. Name the smaller option in one line and let the user pick. |",
  "| **full** | The rules above. Default. |",
  "| **ultra** | Question the request before building: push back on anything the need does not justify, ask clarifying questions, and offer to proceed anyway. Say \"I don't think this is needed, but if you want I'll continue.\" |",
  ].join("\n")

function getInstructions(level: PonytailLevel) {
  const effectiveLevel = normalizeLevel(level) ?? "off"

  return [
    `PONYTAIL MODE ACTIVE — level: ${effectiveLevel}`,
    "",
    filterSkillBodyForMode(SKILL_BODY, effectiveLevel),
  ].join("\n")
}

const sessionLevels = new Map<string, PonytailLevel>()

function defaultLevel(): PonytailLevel {
  const fromEnvironment = normalizeLevel(process.env.PONYTAIL_DEFAULT_MODE)

  return fromEnvironment ?? "off"
}

function levelFor(sessionID: string): PonytailLevel {
  return sessionLevels.get(sessionID) ?? defaultLevel()
}

function setLevelFor(sessionID: string, next: PonytailLevel) {
  sessionLevels.set(sessionID, next)
}

export const Plugin = define({
  id: "opencode.ponytail",
  effect: Effect.fn("PonytailPlugin")(function* (ctx) {
    const hook = (event: SessionRequest) =>
      Effect.gen(function* () {
        const current = levelFor(event.sessionID)
        if (current === "off") return
        event.system.push({ type: "text", text: getInstructions(current) })
      })

    yield* ctx.session.hook("context", hook)
    yield* ctx.session.hook("compaction", hook)
    yield* ctx.session.hook("generate", hook)

    yield* ctx.command.transform((editor) => {
      editor.add({
        name: "ponytail",
        description: "Switch ponytail intensity level (lite/full/ultra/off)",
        execute: (input) =>
          Effect.gen(function* () {
            const next = normalizeLevel(input.prompt.text) ?? levelFor(input.sessionID)

            setLevelFor(input.sessionID, next)

            yield* ctx.session.prompt({
              ...input.prompt,
              sessionID: input.sessionID,
              text: `Switch to ponytail ${next} mode.`,
              delivery: input.delivery,
            })
          }).pipe(Effect.asVoid),
      })
    })
  }),
} satisfies PluginInternal.InternalPlugin)
