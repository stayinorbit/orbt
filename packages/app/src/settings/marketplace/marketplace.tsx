import type { PluginInfo } from "@opencode/client"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { SettingsList } from "@/settings/list"
import { showToast } from "@/shell/notifications/toast"
import { fetchCatalog, installSpec, siteUrl, type CatalogPlugin } from "./catalog"
import "@/settings/settings.css"

type Catalog =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly plugins: readonly CatalogPlugin[] }
  | { readonly status: "error" }

type Busy = { readonly id: string; readonly action: "install" | "remove" }

/**
 * The Marketplace tab: the registry the site publishes, with an install button that runs the bundled
 * CLI. A plugin the app's own server lists shows as installed and can be removed here. Browsers have
 * no CLI, so they get a link to the same list on the site.
 */
export function Marketplace(props: { plugins: readonly PluginInfo[] | undefined; own: boolean }) {
  const language = useLanguage()
  const platform = usePlatform()
  const manager = () => platform.plugins?.manager
  const [catalog, setCatalog] = createSignal<Catalog>({ status: "loading" })
  const [busy, setBusy] = createSignal<Busy>()
  const [attempt, setAttempt] = createSignal(0)

  createEffect(() => {
    attempt()
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    setCatalog({ status: "loading" })
    void fetchCatalog(controller.signal).then(
      (plugins) => {
        if (!controller.signal.aborted) setCatalog({ status: "ready", plugins })
      },
      () => {
        if (!controller.signal.aborted) setCatalog({ status: "error" })
      },
    )
  })

  const loaded = () => {
    const current = catalog()

    return current.status === "ready" ? current.plugins : undefined
  }

  // The server's listing holds the configured spec, which can carry the version.
  const installed = (plugin: CatalogPlugin) =>
    props.plugins?.find(
      (item) =>
        item.source.type === "package" &&
        (item.source.target === plugin.package || item.source.target.startsWith(plugin.package + "@")),
    )

  const run = (plugin: CatalogPlugin, action: Busy["action"]) => {
    const bridge = manager()

    if (!bridge) return

    setBusy({ id: plugin.id, action })
    const current = installed(plugin)

    const request =
      action === "install"
        ? bridge.install(installSpec(plugin))
        : bridge.uninstall(current?.source.type === "package" ? current.source.target : plugin.package)

    void request.then(
      () =>
        showToast({
          variant: "success",
          title: language.t(
            action === "install" ? "settings.marketplace.installSuccess" : "settings.marketplace.removeSuccess",
            { name: plugin.name },
          ),
        }),
      (cause: unknown) =>
        showToast({
          variant: "error",
          title: language.t(
            action === "install" ? "settings.marketplace.installFailed" : "settings.marketplace.removeFailed",
            { name: plugin.name },
          ),
          description: cause instanceof Error ? cause.message : String(cause),
        }),
    ).finally(() => setBusy(undefined))
  }

  return (
    <div class="settings-section">
      <div class="flex items-center justify-between">
        <span class="settings-extension-heading text-13-medium">{language.t("settings.marketplace.heading")}</span>
        <Show when={!props.own}>
          <span class="text-13-regular text-v2-text-text-muted">{language.t("settings.marketplace.desktopOnly")}</span>
        </Show>
      </div>

      <Show when={loaded()}>
        {(plugins) => (
          <Show
            when={plugins().length}
            fallback={<p class="project-settings-extension-empty-description">{language.t("settings.marketplace.empty")}</p>}
          >
            <SettingsList variant="catalog">
              <For each={plugins()}>
                {(plugin) => {
                  const live = () => installed(plugin)

                  const action = () => {
                    const current = busy()

                    return current?.id === plugin.id ? current.action : undefined
                  }

                  return (
                    <div class="settings-extension-row">
                      <div class="settings-extension-lead">
                        <Icon name="cube" class="text-v2-icon-icon-muted shrink-0" />
                        <div class="flex min-w-0 flex-col gap-0.5">
                          <div class="settings-provider-main">
                            <span class="settings-extension-name truncate">{plugin.name}</span>
                            <Show when={live()}>
                              <span class="text-11-regular text-v2-text-text-muted">
                                {language.t("settings.marketplace.installed")}
                              </span>
                            </Show>
                          </div>
                          <span class="text-11-regular text-v2-text-text-muted">{plugin.summary}</span>
                          <span class="text-11-regular text-v2-text-text-muted">
                            {plugin.publisher} · v{plugin.version}
                          </span>
                        </div>
                      </div>
                      <div class="settings-servers-actions">
                        <Show
                          when={props.own && manager()}
                          fallback={
                            <Button
                              size="small"
                              variant="ghost"
                              onClick={() => platform.openExternal(`${siteUrl}/plugins`)}
                            >
                              {language.t("settings.marketplace.openSite")}
                            </Button>
                          }
                        >
                          <Show
                            when={live()}
                            fallback={
                              <Button
                                size="small"
                                variant="outline"
                                disabled={action() !== undefined}
                                aria-busy={action() === "install"}
                                onClick={() => run(plugin, "install")}
                              >
                                {language.t(
                                  action() === "install"
                                    ? "settings.marketplace.installing"
                                    : "settings.marketplace.install",
                                )}
                              </Button>
                            }
                          >
                            <Button
                              size="small"
                              variant="ghost-muted"
                              disabled={action() !== undefined}
                              aria-busy={action() === "remove"}
                              onClick={() => run(plugin, "remove")}
                            >
                              {language.t(
                                action() === "remove"
                                  ? "settings.marketplace.removing"
                                  : "settings.marketplace.remove",
                              )}
                            </Button>
                          </Show>
                        </Show>
                      </div>
                    </div>
                  )
                }}
              </For>
            </SettingsList>
          </Show>
        )}
      </Show>

      <Show when={catalog().status === "loading"}>
        <p class="project-settings-extension-empty-description">{language.t("settings.marketplace.loading")}</p>
      </Show>
      <Show when={catalog().status === "error"}>
        <div class="flex items-center gap-3">
          <p class="project-settings-extension-empty-description">{language.t("settings.marketplace.loadFailed")}</p>
          <Button size="small" variant="ghost-muted" onClick={() => setAttempt((value) => value + 1)}>
            {language.t("common.retry")}
          </Button>
        </div>
      </Show>
    </div>
  )
}
