import type { JSX } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { Marketplace } from "./marketplace"
import { usePluginList } from "./use-plugin-list"

/**
 * The Marketplace as its own settings page. Installing writes the global plugin configuration, so the
 * page shows the whole catalogue with each listing's details instead of one line per row.
 */
export function SettingsMarketplace(props: { headerAction?: JSX.Element }) {
  const language = useLanguage()
  const plugins = usePluginList()

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex min-w-0 flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.tab.marketplace")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">
              {language.t("settings.marketplace.description")}
            </span>
          </div>
          <div class="settings-tab-header-actions">{props.headerAction}</div>
        </div>
      </div>
      <div class="settings-tab-body">
        <Marketplace plugins={plugins.list()} own={plugins.own()} variant="full" />
      </div>
    </>
  )
}
