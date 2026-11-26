import { For, Show } from "solid-js"
import { usePlugin, type MountedSession, type SessionScreen } from "@opencode/plugin/gui"
import type FileDefinition from "./index"
import { type ChangeStore } from "./agent-changes"
import { acceptChange, rejectChange, resolveAll } from "./review-actions"
import { useShared } from "./context"

/** The review list the composer pill opens: every changed file, with per-file and bulk actions. */
export default function AgentReviewPill(props: { session: MountedSession; screen: SessionScreen; close(): void }) {
  const ctx = usePlugin<typeof FileDefinition>()
  // SAFETY: the declared session store's persisted handle has the same value/update shape as ChangeStore.
  const store = ctx.stores.changes(props.session) as ChangeStore
  const files = () => store.value?.files ?? []
  const shared = useShared()

  const input = () => ({ session: props.session, screen: props.screen, store, shared })

  const acceptAll = () => void resolveAll(ctx, { ...input(), mode: "accept" })
  const rejectAll = () => void resolveAll(ctx, { ...input(), mode: "reject" })

  return (
    <div class="flex flex-col gap-0.5 px-0.5 pb-0.5">
      <div class="flex items-center gap-1 px-1 pb-1">
        <button
          type="button"
          class="flex-1 rounded px-2 py-1 text-12-medium hover:bg-v2-background-bg-hover"
          style={{ color: "var(--v2-state-fg-success, #2f9e44)" }}
          onClick={acceptAll}
        >
          {ctx.t("view.agentChange.acceptAll")}
        </button>
        <button
          type="button"
          class="flex-1 rounded px-2 py-1 text-12-medium hover:bg-v2-background-bg-hover"
          style={{ color: "var(--v2-state-fg-danger, #e03131)" }}
          onClick={rejectAll}
        >
          {ctx.t("view.agentChange.rejectAll")}
        </button>
      </div>
      <Show
        when={files().length > 0}
        fallback={
          <div class="px-2 py-1 text-12-regular text-v2-text-text-muted">{ctx.t("view.agentChange.reviewHint")}</div>
        }
      >
        <For each={files()}>
          {(file) => (
            <div class="flex items-center gap-2 rounded px-2 py-1 hover:bg-v2-background-bg-hover">
              <div class="min-w-0 flex-1">
                <div dir="auto" class="truncate text-12-medium">
                  {file.path}
                </div>
                <div class="text-11-regular">
                  <span style={{ color: "var(--v2-state-fg-success, #2f9e44)" }}>+{file.added}</span>
                  <span class="mx-1 opacity-40">·</span>
                  <span style={{ color: "var(--v2-state-fg-danger, #e03131)" }}>−{file.removed}</span>
                </div>
              </div>
              <button
                type="button"
                class="rounded px-1.5 py-0.5 text-12-medium hover:bg-v2-background-bg-hover"
                style={{ color: "var(--v2-state-fg-success, #2f9e44)" }}
                title={ctx.t("view.agentChange.accept")}
                onClick={() => acceptChange(ctx, input(), file)}
              >
                ✓
              </button>
              <button
                type="button"
                class="rounded px-1.5 py-0.5 text-12-medium hover:bg-v2-background-bg-hover"
                style={{ color: "var(--v2-state-fg-danger, #e03131)" }}
                title={ctx.t("view.agentChange.reject")}
                onClick={() => void rejectChange(ctx, input(), file)}
              >
                ✕
              </button>
            </div>
          )}
        </For>
      </Show>
    </div>
  )
}
