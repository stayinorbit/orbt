import { usePlugin } from "@opencode/plugin/gui"
import type FileDefinition from "./index"

/** The editor's AI settings: ghost text, intent coding and ponytail. */
export default function EditorSettings() {
  const ctx = usePlugin<typeof FileDefinition>()
  const ui = ctx.ui
  const preferences = ctx.stores.editor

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
          id="settings-editor-intent-coding"
          title={ctx.t("settings.editor.intentCoding.title")}
          description={ctx.t("settings.editor.intentCoding.description")}
        >
          <ui.Switch
            label={ctx.t("settings.editor.intentCoding.title")}
            hideLabel
            checked={preferences.value.intentCoding}
            onChange={(checked) =>
              preferences.update((draft) => {
                draft.intentCoding = checked
              })
            }
          />
        </ui.SettingsRow>
        <ui.SettingsRow
          id="settings-editor-ponytail"
          title={ctx.t("settings.editor.ponytail.title")}
          description={ctx.t("settings.editor.ponytail.description")}
        >
          <ui.Switch
            label={ctx.t("settings.editor.ponytail.title")}
            hideLabel
            checked={preferences.value.ponytail}
            onChange={(checked) =>
              preferences.update((draft) => {
                draft.ponytail = checked
              })
            }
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
