import { Show } from "solid-js"
import { usePlugin, type MountedSession, type SessionScreen } from "@opencode/plugin/gui"
import type FileDefinition from "./index"
import { type ChangeStore } from "./agent-changes"
import { acceptChange, rejectChange, resolveAll, type ReviewInput } from "./review-actions"
import { useShared } from "./context"

/** The small review control in the top-right of the chat panel's title row. */
export default function AgentReviewHeader(props: {
  session: MountedSession
  screen: SessionScreen
  active: boolean
  compact: boolean
}) {
  const ctx = usePlugin<typeof FileDefinition>()
  // SAFETY: the declared session store's persisted handle has the same value/update shape as ChangeStore.
  const store = ctx.stores.changes(props.session) as ChangeStore
  const files = () => store.value?.files ?? []
  const shared = useShared()

  const input = (): ReviewInput => ({ session: props.session, screen: props.screen, store, shared })

  const open = async () => {
    const current = files()

    if (current.length === 0) return

    type Choice = { kind: "all"; mode: "accept" | "reject" } | { kind: "file"; mode: "accept" | "reject"; path: string }

    const options: Array<{ title: string; value: Choice }> = [
      { title: ctx.t("view.agentChange.acceptAll"), value: { kind: "all", mode: "accept" } },
      { title: ctx.t("view.agentChange.rejectAll"), value: { kind: "all", mode: "reject" } },
      ...current.flatMap((file): Array<{ title: string; value: Choice }> => [
        {
          title: `${ctx.t("view.agentChange.accept")} · ${file.path}  +${file.added} −${file.removed}`,
          value: { kind: "file", mode: "accept", path: file.path },
        },
        {
          title: `${ctx.t("view.agentChange.reject")} · ${file.path}`,
          value: { kind: "file", mode: "reject", path: file.path },
        },
      ]),
    ]

    const choice = await ctx.dialogs.select({
      title: ctx.t("view.agentChange.reviewTitle"),
      options: options.map((option) => ({ title: option.title, value: option.value })),
    })

    if (!choice) return

    if (choice.kind === "all") return void resolveAll(ctx, { ...input(), mode: choice.mode })

    const file = current.find((item) => item.path === choice.path)

    if (!file) return

    if (choice.mode === "accept") acceptChange(ctx, input(), file)
    else void rejectChange(ctx, input(), file)
  }

  return (
    <Show when={files().length > 0}>
      <button
        type="button"
        class="flex shrink-0 items-center gap-1 rounded-full border border-v2-border-border-subtle bg-v2-background-bg-elevated px-2 py-0.5 text-12-medium text-v2-text-text-base hover:bg-v2-background-bg-hover"
        title={ctx.t("view.agentChange.reviewTitle")}
        onClick={() => void open()}
      >
        <span aria-hidden="true">✦</span>
        {ctx.t("view.agentChange.review")} · {files().length}
      </button>
    </Show>
  )
}
