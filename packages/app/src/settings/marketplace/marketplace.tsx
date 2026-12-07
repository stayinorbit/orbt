import type { PluginInfo } from "@opencode/client"
import { Badge } from "@opencode/ui/badge"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Icon } from "@opencode/ui/icon"
import { Loader } from "@opencode/ui/loader"
import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { SettingsList } from "@/settings/list"
import { SettingsRow } from "@/settings/row"
import { showToast } from "@/shell/notifications/toast"
import { catalogUrl, fetchCatalog, installSpec, siteUrl, type CatalogPlugin } from "./catalog"
import { DialogMarketplaceInstall } from "./install-dialog"
import "@/settings/settings.css"

type Catalog =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly plugins: readonly CatalogPlugin[] }
  | { readonly status: "error" }

type Busy = { readonly id: string; readonly action: "install" | "remove" }

/**
 * The Marketplace tab: the registry the site publishes, with an install button that runs the bundled
 * CLI once the user confirms. A plugin the app's own server lists shows as installed and can be
 * removed here. Browsers have no CLI, so they get a link to the same list on the site.
 */
export function Marketplace(props: { plugins: readonly PluginInfo[] | undefined; own: boolean }) {
  const language = useLanguage()
  const platform = usePlatform()
  const dialog = useDialog()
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
        if (!controller.signal.aborted) setCatalog({ status: "ready", plugins: plugins.toSorted(order) })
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

    void request
      .then(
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
      )
      .finally(() => setBusy(undefined))
  }

  // Installing runs third-party code unsandboxed, so the confirm names the package and what it declares.
  const confirm = (plugin: CatalogPlugin) =>
    void dialog.show(() => <DialogMarketplaceInstall plugin={plugin} onConfirm={() => run(plugin, "install")} />)

  const openSite = () => platform.openExternal(`${siteUrl}/plugins`)

  const row = (plugin: CatalogPlugin) => {
    const live = () => installed(plugin)

    const action = () => {
      const current = busy()

      return current?.id === plugin.id ? current.action : undefined
    }

    return (
      <SettingsRow
        align="start"
        title={
          <div class="settings-extension-lead">
            <Icon name="cube" class="text-v2-icon-icon-muted shrink-0" />
            <bdi dir="ltr" class="settings-extension-name truncate">
              {plugin.name}
            </bdi>
            <Show when={live()}>
              <Badge variant="accent">{language.t("settings.marketplace.installed")}</Badge>
            </Show>
          </div>
        }
        description={
          <div class="flex flex-col gap-1">
            <span>{plugin.summary}</span>
            <span class="text-11-regular text-v2-text-text-muted">
              {plugin.publisher} · v{plugin.version}
            </span>
            <Show when={plugin.categories.length}>
              <div class="flex flex-wrap gap-1 pt-0.5">
                <For each={plugin.categories}>{(category) => <Badge variant="subtle">{category}</Badge>}</For>
              </div>
            </Show>
          </div>
        }
      >
        <Show
          when={props.own && manager()}
          fallback={
            <Button size="small" variant="ghost" onClick={openSite}>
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
                onClick={() => confirm(plugin)}
              >
                {language.t(
                  action() === "install" ? "settings.marketplace.installing" : "settings.marketplace.install",
                )}
              </Button>
            }
          >
            <Button
              size="small"
              variant="ghost-danger"
              disabled={action() !== undefined}
              aria-busy={action() === "remove"}
              onClick={() => run(plugin, "remove")}
            >
              {language.t(action() === "remove" ? "settings.marketplace.removing" : "settings.marketplace.remove")}
            </Button>
          </Show>
        </Show>
      </SettingsRow>
    )
  }

  return (
    <section class="settings-section">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex min-w-0 flex-col gap-1">
          <h3 class="settings-section-title">{language.t("settings.marketplace.heading")}</h3>
          <p class="text-13-regular text-v2-text-text-muted">{language.t("settings.marketplace.description")}</p>
        </div>
        <div class="flex items-center gap-2">
          <Show when={!props.own}>
            <span class="text-11-regular text-v2-text-text-muted">
              {language.t("settings.marketplace.desktopOnly")}
            </span>
          </Show>
          <Button
            size="small"
            variant="ghost"
            icon="refresh"
            disabled={catalog().status === "loading"}
            onClick={() => setAttempt((value) => value + 1)}
          >
            {language.t("settings.marketplace.refresh")}
          </Button>
        </div>
      </div>

      <Show when={loaded()}>
        {(plugins) => (
          <Show
            when={plugins().length}
            fallback={
              <SettingsList variant="catalog">
                <SettingsRow
                  title={language.t("settings.marketplace.empty")}
                  description={language.t("settings.marketplace.emptyHint")}
                >
                  <Button size="small" variant="ghost" onClick={openSite}>
                    {language.t("settings.marketplace.openSite")}
                  </Button>
                </SettingsRow>
              </SettingsList>
            }
          >
            <SettingsList variant="catalog">
              <For each={plugins()}>{(plugin) => row(plugin)}</For>
            </SettingsList>
          </Show>
        )}
      </Show>

      <Show when={catalog().status === "loading"}>
        <SettingsList variant="catalog">
          <SettingsRow
            title={language.t("settings.marketplace.loading")}
            description={language.t("settings.marketplace.loadingFrom", { url: catalogUrl })}
          >
            <Loader />
          </SettingsRow>
        </SettingsList>
      </Show>

      <Show when={catalog().status === "error"}>
        <SettingsList variant="catalog">
          <SettingsRow
            title={language.t("settings.marketplace.loadFailed")}
            description={language.t("settings.marketplace.errorHint")}
          >
            <Button size="small" variant="ghost" onClick={() => setAttempt((value) => value + 1)}>
              {language.t("common.retry")}
            </Button>
          </SettingsRow>
        </SettingsList>
      </Show>
    </section>
  )
}

/** Featured listings first, then by name, so the shelf reads the same on the site and in the app. */
function order(left: CatalogPlugin, right: CatalogPlugin) {
  return Number(right.featured === true) - Number(left.featured === true) || left.name.localeCompare(right.name)
}
