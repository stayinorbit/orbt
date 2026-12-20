import { createMemo } from "solid-js"
import { createLatest, usePlugin } from "@opencode/plugin/gui"
import type FileDefinition from "./index"

type CompletionModel = { readonly providerID: string; readonly id: string }

const modelKey = (model: CompletionModel) => `${model.providerID}\u0000${model.id}`

/** The editor's AI completion setting. */
export default function EditorSettings() {
  const ctx = usePlugin<typeof FileDefinition>()
  const ui = ctx.ui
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
    </ui.SettingsLayout>
  )
}
