import { For, Show } from "solid-js"
import { usePlugin, type MountedSession, type SessionScreen } from "@opencode/plugin/gui"
import type FileDefinition from "./index"
import { contentDiff } from "./editor-diff"
import { type ChangeStore } from "./agent-changes"
import { acceptChange, rejectChange, resolveAll } from "./review-actions"
import { useShared } from "./context"

/**
 * The wide strip above the file panel: live agent activity, or the global review row — every pending file with
 * its totals — plus one row per file, with accept and reject buttons.
 */
export default function AgentReviewBar(props: { session: MountedSession; screen: SessionScreen }) {
  const ctx = usePlugin<typeof FileDefinition>()
  // SAFETY: the declared session store's persisted handle has the same value/update shape as ChangeStore.
  const store = ctx.stores.changes(props.session) as ChangeStore
  const files = () => store.value?.files ?? []
  const activity = () => store.value?.activity
  const shared = useShared()

  const activityTone = () => {
    const current = activity()

    if (!current) return undefined

    return {
      color: current.kind === "delete" ? "var(--v2-state-fg-danger, #e03131)" : "var(--v2-state-fg-success, #2f9e44)",
    }
  }

  const input = () => ({ session: props.session, screen: props.screen, store, shared })

  const totals = () => {
    const all = files()

    return all.reduce(
      (acc, file) => ({
        files: acc.files + 1,
        added: acc.added + file.added,
        removed: acc.removed + file.removed,
        hunks: acc.hunks + contentDiff(file.before, file.after).hunks.length,
      }),
      { files: 0, added: 0, removed: 0, hunks: 0 },
    )
  }

  return (
    <Show when={activity() || files().length > 0}>
      <div
        class="file-agent-review-bar flex w-full shrink-0 flex-col gap-0.5 border-b border-v2-border-border-subtle bg-v2-background-bg-base px-3 py-1"
        style={activityTone()}
      >
        <Show when={activity()}>
          {(operation) => (
            <div class="flex w-full items-center gap-3">
              <span
                class="file-agent-activity-dot size-1.5 shrink-0 rounded-full"
                style={{ background: "currentColor" }}
              />
              <span class="shrink-0 text-12-medium">
                {ctx.t(operation().kind === "delete" ? "view.agentChange.deleting" : "view.agentChange.writing")}
              </span>
              <span class="min-w-0 truncate text-12-regular text-v2-text-text-muted">{operation().path}</span>
            </div>
          )}
        </Show>
        <Show when={files().length > 0}>
          <div class="flex w-full items-center gap-3">
            <span class="shrink-0 text-12-medium">{ctx.t("view.agentChange.title")}</span>
            <span class="shrink-0 text-12-medium" style={{ color: "var(--v2-state-fg-success, #2f9e44)" }}>
              +{totals().added}
            </span>
            <span class="shrink-0 text-12-medium" style={{ color: "var(--v2-state-fg-danger, #e03131)" }}>
              −{totals().removed}
            </span>
            <span class="min-w-0 truncate text-11-regular text-v2-text-text-muted">
              {ctx.t("view.agentChange.files", { files: totals().files, hunks: totals().hunks })}
            </span>
            <div class="ml-auto flex shrink-0 items-center gap-2">
              <button
                type="button"
                class="file-agent-review-button file-agent-review-accept rounded-md px-3 py-1.5 text-12-medium"
                onClick={() => void resolveAll(ctx, { ...input(), mode: "accept" })}
              >
                {ctx.t("view.agentChange.acceptAll")}
              </button>
              <button
                type="button"
                class="file-agent-review-button file-agent-review-reject rounded-md px-3 py-1.5 text-12-medium"
                onClick={() => void resolveAll(ctx, { ...input(), mode: "reject" })}
              >
                {ctx.t("view.agentChange.rejectAll")}
              </button>
            </div>
          </div>
        </Show>
        <For each={files()}>
          {(file) => (
            <div class="flex w-full items-center gap-3">
              <span class="shrink-0 text-12-medium" style={{ color: "var(--v2-state-fg-success, #2f9e44)" }}>
                +{file.added}
              </span>
              <span class="shrink-0 text-12-medium" style={{ color: "var(--v2-state-fg-danger, #e03131)" }}>
                −{file.removed}
              </span>
              <span class="min-w-0 truncate text-11-regular text-v2-text-text-muted">{file.path}</span>
              <div class="ml-auto flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  class="file-agent-review-button file-agent-review-accept rounded-md px-3 py-1.5 text-12-medium"
                  onClick={() => acceptChange(ctx, input(), file)}
                >
                  {ctx.t("view.agentChange.accept")}
                </button>
                <button
                  type="button"
                  class="file-agent-review-button file-agent-review-reject rounded-md px-3 py-1.5 text-12-medium"
                  onClick={() => void rejectChange(ctx, input(), file)}
                >
                  {ctx.t("view.agentChange.reject")}
                </button>
              </div>
            </div>
          )}
        </For>
      </div>
    </Show>
  )
}
