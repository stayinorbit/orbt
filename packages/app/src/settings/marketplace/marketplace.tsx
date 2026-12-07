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
import "./marketplace.css"

type Catalog =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly plugins: readonly CatalogPlugin[] }
  | { readonly status: "error" }

type Busy = { readonly id: string; readonly action: "install" | "remove" }

/** `full` lists every detail of a listing; `compact` is the one-line row the Extensions tab shows. */
type Variant = "compact" | "full"

/**
 * The Marketplace: the registry the site publishes, with an install button that runs the bundled CLI
 * once the user confirms. A plugin the app's own server lists shows as installed and can be removed
 * here. Browsers have no CLI, so they get a link to the same list on the site.
 */
export function Marketplace(props: { plugins: readonly PluginInfo[] | undefined; own: boolean; variant?: Variant }) {
  const language = useLanguage()
  const platform = usePlatform()
  const dialog = useDialog()
  const manager = () => platform.plugins?.manager
  const [catalog, setCatalog] = createSignal<Catalog>({ status: "loading" })
  const [busy, setBusy] = createSignal<Busy>()
  const [attempt, setAttempt] = createSignal(0)
  const full = () => props.variant === "full"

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

  const action = (plugin: CatalogPlugin) => {
    const current = busy()

    return current?.id === plugin.id ? current.action : undefined
  }

  // What the listing declares it touches. Disclosure only: a plugin is not held to it.
  const declared = (plugin: CatalogPlugin) => {
    const value = plugin.permissions

    return [
      ...(value?.network?.length
        ? [language.t("settings.marketplace.confirm.network", { hosts: value.network.join(", ") })]
        : []),
      ...(value?.filesystem ? [language.t("settings.marketplace.confirm.files")] : []),
      ...(value?.shell ? [language.t("settings.marketplace.confirm.shell")] : []),
    ]
  }

  const controls = (plugin: CatalogPlugin) => (
    <Show
      when={props.own && manager()}
      fallback={
        <Button size="small" variant="ghost" onClick={openSite}>
          {language.t("settings.marketplace.openSite")}
        </Button>
      }
    >
      <Show
        when={installed(plugin)}
        fallback={
          <Button
            size="small"
            variant="outline"
            disabled={action(plugin) !== undefined}
            aria-busy={action(plugin) === "install"}
            onClick={() => confirm(plugin)}
          >
            {language.t(action(plugin) === "install" ? "settings.marketplace.installing" : "settings.marketplace.install")}
          </Button>
        }
      >
        <Button
          size="small"
          variant="ghost-danger"
          disabled={action(plugin) !== undefined}
          aria-busy={action(plugin) === "remove"}
          onClick={() => run(plugin, "remove")}
        >
          {language.t(action(plugin) === "remove" ? "settings.marketplace.removing" : "settings.marketplace.remove")}
        </Button>
      </Show>
    </Show>
  )

  const row = (plugin: CatalogPlugin) => (
    <SettingsRow
      align="start"
      title={
        <div class="settings-extension-lead">
          <Icon name="cube" class="text-v2-icon-icon-muted shrink-0" />
          <bdi dir="ltr" class="settings-extension-name truncate">
            {plugin.name}
          </bdi>
          <Show when={installed(plugin)}>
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
      {controls(plugin)}
    </SettingsRow>
  )

  const card = (plugin: CatalogPlugin) => (
    <article class="marketplace-card">
      <div class="marketplace-card-head">
        <div class="flex min-w-0 flex-col gap-1">
          <div class="settings-extension-lead">
            <Icon name="cube" class="text-v2-icon-icon-muted shrink-0" />
            <bdi dir="ltr" class="settings-extension-name truncate">
              {plugin.name}
            </bdi>
            <Show when={installed(plugin)}>
              <Badge variant="accent">{language.t("settings.marketplace.installed")}</Badge>
            </Show>
            <Show when={plugin.featured}>
              <Badge variant="subtle">{language.t("settings.marketplace.featured")}</Badge>
            </Show>
          </div>
          <p class="text-13-regular text-v2-text-text-muted">{plugin.summary}</p>
        </div>
        <div class="marketplace-card-actions">{controls(plugin)}</div>
      </div>

      <Show when={plugin.description}>
        <p class="marketplace-description">{plugin.description}</p>
      </Show>

      <dl class="marketplace-facts">
        <div class="marketplace-fact">
          <dt>{language.t("settings.marketplace.fact.publisher")}</dt>
          <dd>{plugin.publisher}</dd>
        </div>
        <div class="marketplace-fact">
          <dt>{language.t("settings.marketplace.fact.version")}</dt>
          <dd>v{plugin.version}</dd>
        </div>
        <div class="marketplace-fact">
          <dt>{language.t("settings.marketplace.fact.package")}</dt>
          <dd class="marketplace-mono">{installSpec(plugin)}</dd>
        </div>
        <Show when={plugin.os?.length}>
          <div class="marketplace-fact">
            <dt>{language.t("settings.marketplace.fact.platforms")}</dt>
            <dd>{plugin.os?.join(", ")}</dd>
          </div>
        </Show>
        <div class="marketplace-fact">
          <dt>{language.t("settings.marketplace.fact.access")}</dt>
          <dd>
            <Show when={declared(plugin).length} fallback={language.t("settings.marketplace.confirm.none")}>
              {declared(plugin).join(" · ")}
            </Show>
          </dd>
        </div>
      </dl>

      <Show when={plugin.categories.length}>
        <div class="marketplace-chips">
          <For each={plugin.categories}>{(category) => <Badge variant="subtle">{category}</Badge>}</For>
        </div>
      </Show>

      <Show when={plugin.repository || plugin.homepage}>
        <div class="marketplace-links">
          <Show when={plugin.repository}>
            {(url) => (
              <Button size="small" variant="ghost-muted" onClick={() => platform.openExternal(url())}>
                {language.t("settings.marketplace.repository")}
              </Button>
            )}
          </Show>
          <Show when={plugin.homepage}>
            {(url) => (
              <Button size="small" variant="ghost-muted" onClick={() => platform.openExternal(url())}>
                {language.t("settings.marketplace.homepage")}
              </Button>
            )}
          </Show>
        </div>
      </Show>
    </article>
  )

  const notice = (title: string, description: string, retry?: boolean) => (
    <SettingsList variant="catalog">
      <SettingsRow title={title} description={description}>
        <Button size="small" variant="ghost" onClick={() => setAttempt((value) => value + 1)}>
          {language.t(retry ? "settings.marketplace.refresh" : "common.retry")}
        </Button>
      </SettingsRow>
    </SettingsList>
  )

  return (
    <section class="settings-section">
      <div class="marketplace-toolbar">
        <Show
          when={full()}
          fallback={
            <div class="flex min-w-0 flex-col gap-1">
              <h3 class="settings-section-title">{language.t("settings.marketplace.heading")}</h3>
              <p class="text-13-regular text-v2-text-text-muted">{language.t("settings.marketplace.description")}</p>
            </div>
          }
        >
          <span class="marketplace-count">
            <Show when={loaded()} fallback={language.t("settings.marketplace.loading")}>
              {(plugins) => language.plural("settings.marketplace.count", plugins().length)}
            </Show>
          </span>
        </Show>
        <div class="marketplace-toolbar-actions">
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
            fallback={notice(
              language.t("settings.marketplace.empty"),
              language.t("settings.marketplace.emptyHint"),
            )}
          >
            <Show
              when={full()}
              fallback={
                <SettingsList variant="catalog">
                  <For each={plugins()}>{(plugin) => row(plugin)}</For>
                </SettingsList>
              }
            >
              <div class="marketplace-list">
                <For each={plugins()}>{(plugin) => card(plugin)}</For>
              </div>
            </Show>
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
        {notice(language.t("settings.marketplace.loadFailed"), language.t("settings.marketplace.errorHint"))}
      </Show>
    </section>
  )
}

/** Featured listings first, then by name, so the shelf reads the same on the site and in the app. */
function order(left: CatalogPlugin, right: CatalogPlugin) {
  return Number(right.featured === true) - Number(left.featured === true) || left.name.localeCompare(right.name)
}
