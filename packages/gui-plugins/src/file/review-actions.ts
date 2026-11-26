import { usePlugin, type MountedSession, type SessionScreen } from "@opencode/plugin/gui"
import type FileDefinition from "./index"
import { removeChange, type AgentFileChange, type ChangeStore } from "./agent-changes"
import type { FileShared } from "./context"

/** What the accept/reject actions need: the session and its screen, plus the session's review store. */
export type ReviewInput = {
  session: MountedSession
  screen: SessionScreen
  store: ChangeStore
  shared: FileShared
}

/** Plugin context the shared actions read toasts/dialogs/t from. Callers pass their own `ctx`. */
export type ReviewContext = ReturnType<typeof usePlugin<typeof FileDefinition>>

/** Accepts a file: the agent's write is already on disk, so this only withdraws the review. */
export function acceptChange(ctx: ReviewContext, input: ReviewInput, change: AgentFileChange) {
  if (change.permissionRequestID)
    void input.session.server.client.permission
      .reply({ sessionID: input.session.id, requestID: change.permissionRequestID, decision: "once" })
      .catch(() => undefined)

  removeChange(input.store, change.path, change.after)
  ctx.toast.show({ variant: "success", title: ctx.t("view.agentChange.kept") })
}

/** Reverts a rejected file to its before text and withdraws the review. Returns false when the revert failed. */
export async function rejectChange(ctx: ReviewContext, input: ReviewInput, change: AgentFileChange) {
  const ok = await restoreChange(ctx, input, change)

  if (!ok) return false

  if (change.permissionRequestID)
    void input.session.server.client.permission
      .reply({ sessionID: input.session.id, requestID: change.permissionRequestID, decision: "reject" })
      .catch(() => undefined)

  removeChange(input.store, change.path, change.after)
  ctx.toast.show({ variant: "success", title: ctx.t("view.agentChange.rejected") })

  return true
}

/**
 * Asks before overwriting when the file moved on, writes the rejected change back, clears the editor draft and
 * syncs the file. Created files are emptied rather than written as the old empty string — the tree has no
 * file-delete API yet, so rejecting a created file leaves an empty file behind.
 */
export async function restoreChange(ctx: ReviewContext, input: ReviewInput, change: AgentFileChange): Promise<boolean> {
  const shared = input.shared

  if (input.screen.file.get(change.path)?.content?.content !== change.after) {
    const confirmed = await ctx.dialogs.confirm({
      title: ctx.t("view.agentChange.rejectTitle"),
      description: ctx.t("view.agentChange.rejectDescription"),
      confirm: ctx.t("view.agentChange.reject"),
      cancel: ctx.t("view.agentChange.cancel"),
      danger: true,
    })

    if (!confirmed) return false
  }

  try {
    await input.session.server.client.experimental.file.write({
      path: change.path,
      location: { directory: input.session.location?.directory ?? input.screen.file.root },
      payload: new TextEncoder().encode(change.created ? "" : change.before),
    })
    shared.draft.clear(input.session.key, change.path)
    await input.screen.file.sync(change.path, { force: true, silent: true })

    return true
  } catch (cause) {
    ctx.toast.show({
      variant: "error",
      title: ctx.t("common.requestFailed"),
      description: cause instanceof Error ? cause.message : String(cause),
    })

    return false
  }
}

/**
 * Resolves every pending file: accepts or rejects it per `mode`. Rejects confirm once up front; failures are
 * collected and keep their file in the list, and one error toast lists them at the end.
 */
export async function resolveAll(ctx: ReviewContext, input: ReviewInput & { mode: "accept" | "reject" }): Promise<string[]> {
  if (input.mode === "reject") {
    const confirmed = await ctx.dialogs.confirm({
      title: ctx.t("view.agentChange.rejectTitle"),
      description: ctx.t("view.agentChange.rejectDescription"),
      confirm: ctx.t("view.agentChange.rejectAll"),
      cancel: ctx.t("view.agentChange.cancel"),
      danger: true,
    })

    if (!confirmed) return []
  }

  const failed: string[] = []

  for (const change of input.store.value?.files ?? []) {
    if (input.mode === "accept") acceptChange(ctx, input, change)
    else if (!(await rejectChange(ctx, input, change))) failed.push(change.path)
  }

  if (failed.length > 0)
    ctx.toast.show({ variant: "error", title: ctx.t("view.agentChange.failed"), description: failed.join(", ") })

  return failed
}
