import { createMemo, createSignal, For, Show } from "solid-js"
import { useI18n } from "@opencode/ui/context/i18n"
import { createLatest, usePlugin } from "@opencode/plugin/gui"
import type FileDefinition from "./index"

type CompletionModel = { readonly providerID: string; readonly id: string }

const modelKey = (model: CompletionModel) => `${model.providerID}\u0000${model.id}`

/** The editor's AI completion setting. */
export default function EditorSettings() {
  const ctx = usePlugin<typeof FileDefinition>()
  const ui = ctx.ui
  const i18n = useI18n()
  const preferences = ctx.stores.editor

  // Settings is not tied to a session, so read the model catalog of the app's own server, else any listed one.
  const server = createMemo(() => {
    const listed = ctx.servers.list().flatMap((id) => {
      const current = ctx.servers.get(id)

      return current ? [current] : []
    })

    return listed.find((item) => item.builtin) ?? listed[0]
  })

  // The catalog may not be loaded yet on a cold window; sync it once for the server in view.
  createLatest(server, (current) => current.data.location.model.sync())

  const models = createMemo(
    () => server()?.data.location.model.list()?.filter((model) => model.status !== "deprecated") ?? [],
  )

  const options = createMemo(() => {
    const selected = preferences.value.completionModel
    const available = models()

    // Keep a stored model visible by id while the catalog loads or when it is gone from the server.
    const stored =
      selected && !available.some((model) => model.providerID === selected.providerID && model.id === selected.id)
        ? [{ value: modelKey(selected), label: selected.id }]
        : []

    return [
      { value: "", label: ctx.t("settings.editor.completionModel.chat") },
      ...stored,
      ...available.map((model) => ({ value: modelKey(model), label: model.name })),
    ]
  })

  const [refresh, setRefresh] = createSignal(0)
  const [clearing, setClearing] = createSignal(false)
  const [clearError, setClearError] = createSignal<{ readonly message: string } | undefined>(undefined)

  const historyKey = createMemo(
    () => {
      const current = server()

      return current ? { server: current, refresh: refresh() } : undefined
    },
    undefined,
    {
      equals: (previous, next) =>
        previous?.server.id === next?.server.id &&
        previous?.server.client === next?.server.client &&
        previous?.refresh === next?.refresh,
    },
  )

  const history = createLatest(historyKey, (key, signal) =>
    key.server.client.experimental.completionHistory.list({ signal }),
  )

  const loadError = createMemo(() => {
    const error = history.error

    if (error === undefined) return

    return { message: error instanceof Error ? error.message : String(error) }
  })

  const timefmt = createMemo(() => new Intl.DateTimeFormat(i18n.locale(), { dateStyle: "medium", timeStyle: "short" }))

  const clear = () => {
    const current = server()

    if (!current || clearing()) return

    setClearing(true)
    setClearError(undefined)
    void current.client.experimental.completionHistory.clear({ signal: ctx.signal }).then(
      () => {
        if (ctx.signal.aborted) return
        setClearing(false)
        setRefresh((value) => value + 1)
      },
      (error) => {
        if (ctx.signal.aborted) return
        setClearing(false)
        setClearError({ message: error instanceof Error ? error.message : String(error) })
      },
    )
  }

  return (
    <ui.SettingsLayout title={ctx.t("settings.editor.title")} description={ctx.t("settings.editor.description")}>
      <ui.SettingsSection title={ctx.t("settings.editor.completion.title")}>
        <ui.SettingsRow
          id="settings-editor-ghost-text"
          title={ctx.t("settings.editor.ghostText.title")}
          description={ctx.t("settings.editor.ghostText.description")}
        >
          <ui.Switch
            label={ctx.t("settings.editor.ghostText.title")}
            hideLabel
            checked={preferences.value.ghostText}
            onChange={(checked) =>
              preferences.update((draft) => {
                draft.ghostText = checked
              })
            }
          />
        </ui.SettingsRow>
        <ui.SettingsRow
          id="settings-editor-completion-model"
          title={ctx.t("settings.editor.completionModel.title")}
          description={ctx.t("settings.editor.completionModel.description")}
        >
          <ui.Select
            label={ctx.t("settings.editor.completionModel.title")}
            options={options()}
            value={preferences.value.completionModel ? modelKey(preferences.value.completionModel) : ""}
            disabled={!server()}
            onChange={(value) => {
              const model = models().find((item) => modelKey(item) === value)
              preferences.update((draft) => {
                draft.completionModel = model ? { providerID: model.providerID, id: model.id } : undefined
              })
            }}
          />
        </ui.SettingsRow>
        <ui.SettingsRow
          title={ctx.t("settings.editor.privacy.title")}
          description={ctx.t("settings.editor.privacy.description")}
        />
      </ui.SettingsSection>
      <ui.SettingsSection
        footer={
          <>
            <Show when={loadError()}>
              {(error) => (
                <p class="text-12-regular text-v2-state-fg-danger" role="alert">
                  {ctx.t("settings.editor.history.loadFailed", { message: error().message })}
                </p>
              )}
            </Show>
            <Show when={clearError()}>
              {(error) => (
                <p class="text-12-regular text-v2-state-fg-danger" role="alert">
                  {ctx.t("settings.editor.history.clearFailed", { message: error().message })}
                </p>
              )}
            </Show>
          </>
        }
      >
        <ui.SettingsRow
          id="settings-editor-completion-history"
          title={ctx.t("settings.editor.history.title")}
          description={ctx.t("settings.editor.history.description")}
        >
          <div class="flex items-center gap-2">
            <ui.Button
              size="small"
              variant="neutral"
              busy={history.loading}
              disabled={!server()}
              onClick={() => {
                setClearError(undefined)
                setRefresh((value) => value + 1)
              }}
            >
              {ctx.t("settings.editor.history.refresh")}
            </ui.Button>
            <ui.Button
              size="small"
              variant="ghost"
              busy={clearing()}
              disabled={!server() || !history.latest?.length}
              onClick={clear}
            >
              {ctx.t("settings.editor.history.clear")}
            </ui.Button>
          </div>
        </ui.SettingsRow>
        <Show when={!server()}>
          <p class="py-4 text-12-regular text-v2-text-text-muted">
            {ctx.t("settings.editor.history.unavailable")}
          </p>
        </Show>
        <Show when={server()}>
          <Show when={history.loading && !history.latest}>
            <p class="py-4 text-12-regular text-v2-text-text-muted" role="status">
              {ctx.t("settings.editor.history.loading")}
            </p>
          </Show>
          <Show when={history.latest}>
            {(entries) => (
              <div class="flex flex-col gap-3 py-4">
                <Show
                  when={entries().length > 0}
                  fallback={
                    <p class="text-12-regular text-v2-text-text-muted">{ctx.t("settings.editor.history.empty")}</p>
                  }
                >
                  <For each={entries()}>
                    {(entry) => (
                      <article class="flex flex-col gap-2 border-b border-v2-border-border-base pb-3 last:border-b-0 last:pb-0">
                        <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <span class="min-w-0 break-all text-12-medium text-v2-text-text-base">{entry.path}</span>
                          <time
                            class="shrink-0 text-12-regular tabular-nums text-v2-text-text-muted"
                            datetime={new Date(entry.created).toISOString()}
                          >
                            {timefmt().format(entry.created)}
                          </time>
                        </div>
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-12-regular text-v2-text-text-muted">
                          <span class="text-12-mono">
                            {entry.model
                              ? `${entry.model.providerID}/${entry.model.id}${entry.model.variant ? `#${entry.model.variant}` : ""}`
                              : ctx.t("settings.editor.history.noModel")}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.language}</span>
                        </div>
                        <div class="flex flex-col gap-1">
                          <span class="text-12-medium text-v2-text-text-muted">
                            {ctx.t("settings.editor.history.prompt")}
                          </span>
                          <pre class="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-12-mono text-v2-text-text-base">{entry.prompt}</pre>
                        </div>
                        <Show when={entry.text !== undefined}>
                          <div class="flex flex-col gap-1">
                            <span class="text-12-medium text-v2-text-text-muted">
                              {ctx.t("settings.editor.history.reply")}
                            </span>
                            <Show
                              when={entry.text}
                              fallback={
                                <p class="text-12-regular text-v2-text-text-muted">
                                  {ctx.t("settings.editor.history.emptyReply")}
                                </p>
                              }
                            >
                              {(text) => (
                                <pre class="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-12-mono text-v2-text-text-base">{text()}</pre>
                              )}
                            </Show>
                          </div>
                        </Show>
                        <Show when={entry.error}>
                          {(error) => (
                            <div class="flex flex-col gap-1">
                              <span class="text-12-medium text-v2-state-fg-danger">
                                {ctx.t("settings.editor.history.error")}
                              </span>
                              <p
                                class="whitespace-pre-wrap break-words text-12-regular text-v2-state-fg-danger"
                                role="alert"
                              >
                                {error()}
                              </p>
                            </div>
                          )}
                        </Show>
                      </article>
                    )}
                  </For>
                </Show>
              </div>
            )}
          </Show>
        </Show>
      </ui.SettingsSection>
    </ui.SettingsLayout>
  )
}
