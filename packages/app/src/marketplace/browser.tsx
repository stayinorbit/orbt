import { Badge } from "@opencode/ui/badge"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Icon } from "@opencode/ui/icon"
import { Loader } from "@opencode/ui/loader"
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { fetchCatalog, installSpec, siteUrl, type CatalogPlugin } from "@/settings/marketplace/catalog"
import { DialogMarketplaceInstall } from "@/settings/marketplace/install-dialog"
import { usePluginList } from "@/settings/marketplace/use-plugin-list"
import { fetchSkills, skillSource, type CatalogSkill } from "./catalog"
import "./browser.css"

type Filter = "all" | "plugins" | "skills"

type Listing =
  | { readonly kind: "plugin"; readonly id: string; readonly plugin: CatalogPlugin }
  | { readonly kind: "skill"; readonly id: string; readonly skill: CatalogSkill }

type Busy = { readonly id: string; readonly action: "install" | "remove" }

/**
 * The Marketplace as an extension browser: a searchable list beside a detail pane. Plugins install through the
 * desktop plugin manager; a skill is a source URL added to the global configuration that the server pulls.
 */
export function MarketplaceBrowser() {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const dialog = useDialog()
  const installed = usePluginList()
  const manager = () => platform.plugins?.manager

  const [plugins, setPlugins] = createSignal<readonly CatalogPlugin[]>([])
  const [skills, setSkills] = createSignal<readonly CatalogSkill[]>([])
  const [sources, setSources] = createSignal<readonly string[]>()
  const [loading, setLoading] = createSignal(true)
  const [failed, setFailed] = createSignal(false)
  const [query, setQuery] = createSignal("")
  const [filter, setFilter] = createSignal<Filter>("all")
  const [selected, setSelected] = createSignal<string>()
  const [busy, setBusy] = createSignal<Busy>()
  const [attempt, setAttempt] = createSignal(0)

  createEffect(() => {
    attempt()
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    setLoading(true)
    setFailed(false)
    void Promise.allSettled([fetchCatalog(controller.signal), fetchSkills(controller.signal)]).then(
      ([pluginResult, skillResult]) => {
        if (controller.signal.aborted) return

        if (pluginResult.status === "fulfilled") setPlugins(pluginResult.value.toSorted(featuredFirst))

        if (skillResult.status === "fulfilled") setSkills(skillResult.value)

        setFailed(pluginResult.status === "rejected" && skillResult.status === "rejected")
        setLoading(false)
      },
    )
  })

  // The skill sources the global configuration declares, which is what an installed skill means here.
  const readSources = () =>
    void sdk.api.config.get().then(
      (entries) => {
        const boundary = entries.findIndex((entry) => entry.type === "directory")
        const global = boundary === -1 ? entries : entries.slice(0, boundary)

        setSources(global.flatMap((entry) => (entry.type === "document" ? (entry.info.skills ?? []) : [])))
      },
      () => setSources(undefined),
    )

  createEffect(() => readSources())
  onCleanup(sdk.event.on("config.updated", () => readSources()))

  const pluginInstalled = (plugin: CatalogPlugin) =>
    installed.list()?.find(
      (item) =>
        item.source.type === "package" &&
        (item.source.target === plugin.package || item.source.target.startsWith(`${plugin.package}@`)),
    )

  const skillInstalled = (skill: CatalogSkill) => sources()?.includes(skillSource(skill)) ?? false

  const listings = createMemo<Listing[]>(() => {
    const kind = filter()

    const items: Listing[] = [
      ...(kind === "skills"
        ? []
        : plugins().map((plugin) => ({ kind: "plugin" as const, id: `plugin:${plugin.id}`, plugin }))),
      ...(kind === "plugins"
        ? []
        : skills().map((skill) => ({ kind: "skill" as const, id: `skill:${skill.id}`, skill }))),
    ]

    const text = query().trim().toLowerCase()

    if (!text) return items

    return items.filter((item) => (item.kind === "plugin" ? searchText(item.plugin) : searchText(item.skill)).includes(text))
  })

  const active = createMemo(() => listings().find((item) => item.id === selected()) ?? listings()[0])

  const report = (action: Busy["action"], name: string, cause?: unknown) =>
    showToast({
      variant: cause === undefined ? "success" : "error",
      title: language.t(
        action === "install"
          ? cause === undefined
            ? "settings.marketplace.installSuccess"
            : "settings.marketplace.installFailed"
          : cause === undefined
            ? "settings.marketplace.removeSuccess"
            : "settings.marketplace.removeFailed",
        { name },
      ),
      description: cause === undefined ? undefined : cause instanceof Error ? cause.message : String(cause),
    })

  const runPlugin = (plugin: CatalogPlugin, action: Busy["action"]) => {
    const bridge = manager()

    if (!bridge) return

    setBusy({ id: `plugin:${plugin.id}`, action })

    const current = pluginInstalled(plugin)

    const request =
      action === "install"
        ? bridge.install(installSpec(plugin))
        : bridge.uninstall(current?.source.type === "package" ? current.source.target : plugin.package)

    void request
      .then(
        () => report(action, plugin.name),
        (cause: unknown) => report(action, plugin.name, cause),
      )
      .finally(() => setBusy(undefined))
  }

  const runSkill = (skill: CatalogSkill, action: Busy["action"]) => {
    const source = skillSource(skill)

    setBusy({ id: `skill:${skill.id}`, action })
    void sdk.api.experimental.config
      .update({ skills: action === "install" ? { add: [source] } : { remove: [source] } })
      .then(
        () => {
          setSources((current) =>
            action === "install" ? [...(current ?? []), source] : (current ?? []).filter((item) => item !== source),
          )
          report(action, skill.name)
        },
        (cause: unknown) => report(action, skill.name, cause),
      )
      .finally(() => setBusy(undefined))
  }

  const confirmInstall = (plugin: CatalogPlugin) =>
    void dialog.show(() => <DialogMarketplaceInstall plugin={plugin} onConfirm={() => runPlugin(plugin, "install")} />)

  const detail = () => {
    const item = active()

    if (!item) return null

    if (item.kind === "skill")
      return (
        <SkillDetail
          skill={item.skill}
          installed={skillInstalled(item.skill)}
          busy={busy()?.id === item.id ? busy()?.action : undefined}
          onAdd={() => runSkill(item.skill, "install")}
          onRemove={() => runSkill(item.skill, "remove")}
        />
      )

    return (
      <PluginDetail
        plugin={item.plugin}
        installed={!!pluginInstalled(item.plugin)}
        manageable={!!manager()}
        busy={busy()?.id === item.id ? busy()?.action : undefined}
        onInstall={() => confirmInstall(item.plugin)}
        onRemove={() => runPlugin(item.plugin, "remove")}
      />
    )
  }

  return (
    <div class="mkt">
      <header class="mkt-head">
        <h1 class="mkt-title">{language.t("settings.tab.marketplace")}</h1>
        <label class="mkt-search">
          <Icon name="magnifying-glass" />
          <input
            type="search"
            placeholder={language.t("settings.marketplace.search")}
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
        <Button size="small" variant="ghost" disabled={loading()} onClick={() => setAttempt((value) => value + 1)}>
          {language.t("settings.marketplace.refresh")}
        </Button>
      </header>
      <nav class="mkt-filters" aria-label={language.t("settings.marketplace.filters")}>
        <For each={["all", "plugins", "skills"] as const}>
          {(kind) => (
            <button type="button" data-active={filter() === kind ? "true" : undefined} onClick={() => setFilter(kind)}>
              {language.t(`settings.marketplace.filter.${kind}`)}
            </button>
          )}
        </For>
      </nav>
      <div class="mkt-body">
        <div class="mkt-list">
          <Show when={loading()}>
            <div class="mkt-notice">
              <Loader />
              <span>{language.t("settings.marketplace.loading")}</span>
            </div>
          </Show>
          <Show when={failed()}>
            <div class="mkt-notice">
              <p>{language.t("settings.marketplace.loadFailed")}</p>
              <Button size="small" variant="ghost" onClick={() => setAttempt((value) => value + 1)}>
                {language.t("common.retry")}
              </Button>
            </div>
          </Show>
          <For each={listings()}>
            {(item) => (
              <ListingRow
                item={item}
                active={active()?.id === item.id}
                installed={item.kind === "plugin" ? !!pluginInstalled(item.plugin) : skillInstalled(item.skill)}
                onSelect={() => setSelected(item.id)}
              />
            )}
          </For>
          <Show when={!loading() && !failed() && listings().length === 0}>
            <p class="mkt-notice">{language.t("settings.marketplace.noResults")}</p>
          </Show>
        </div>
        <section class="mkt-detail">
          <Show when={active()} fallback={<p class="mkt-notice">{language.t("settings.marketplace.detail.select")}</p>}>
            {detail()}
          </Show>
        </section>
      </div>
    </div>
  )
}

function ListingRow(props: { item: Listing; active: boolean; installed: boolean; onSelect: () => void }) {
  const language = useLanguage()

  const name = () => (props.item.kind === "plugin" ? props.item.plugin.name : props.item.skill.name)
  const publisher = () => (props.item.kind === "plugin" ? props.item.plugin.publisher : props.item.skill.publisher)
  const summary = () => (props.item.kind === "plugin" ? props.item.plugin.summary : props.item.skill.summary)
  const version = () => (props.item.kind === "plugin" ? props.item.plugin.version : props.item.skill.version)

  return (
    <button type="button" class="mkt-row" data-selected={props.active ? "true" : undefined} onClick={props.onSelect}>
      <span class="mkt-row-icon">
        <Icon name={props.item.kind === "plugin" ? "extensions" : "post-skill"} />
      </span>
      <span class="mkt-row-text">
        <span class="mkt-row-name">
          <bdi dir="ltr">{name()}</bdi>
          <Show when={props.installed}>
            <span class="mkt-row-installed">{language.t("settings.marketplace.installed")}</span>
          </Show>
        </span>
        <span class="mkt-row-summary">{summary()}</span>
        <span class="mkt-row-meta">
          {publisher()} · v{version()}
        </span>
      </span>
    </button>
  )
}

function PluginDetail(props: {
  plugin: CatalogPlugin
  installed: boolean
  manageable: boolean
  busy: Busy["action"] | undefined
  onInstall: () => void
  onRemove: () => void
}) {
  const language = useLanguage()
  const platform = usePlatform()

  return (
    <article class="mkt-detail-body">
      <header class="mkt-detail-head">
        <span class="mkt-detail-icon">
          <Icon name="extensions" />
        </span>
        <div class="mkt-detail-title">
          <h2>{props.plugin.name}</h2>
          <p class="mkt-detail-publisher">{props.plugin.publisher}</p>
        </div>
        <Show when={props.installed}>
          <Badge variant="accent">{language.t("settings.marketplace.installed")}</Badge>
        </Show>
        <Show when={props.plugin.featured}>
          <Badge variant="subtle">{language.t("settings.marketplace.featured")}</Badge>
        </Show>
      </header>
      <p class="mkt-detail-description">{props.plugin.description ?? props.plugin.summary}</p>
      <dl class="mkt-facts">
        <div>
          <dt>{language.t("settings.marketplace.fact.version")}</dt>
          <dd>v{props.plugin.version}</dd>
        </div>
        <div>
          <dt>{language.t("settings.marketplace.fact.package")}</dt>
          <dd class="mkt-mono">{installSpec(props.plugin)}</dd>
        </div>
        <Show when={props.plugin.categories.length > 0}>
          <div>
            <dt>{language.t("settings.marketplace.fact.categories")}</dt>
            <dd>{props.plugin.categories.join(", ")}</dd>
          </div>
        </Show>
        <Show when={props.plugin.os?.length}>
          <div>
            <dt>{language.t("settings.marketplace.fact.platforms")}</dt>
            <dd>{props.plugin.os?.join(", ")}</dd>
          </div>
        </Show>
      </dl>
      <div class="mkt-detail-actions">
        <Show
          when={props.manageable}
          fallback={
            <Button size="small" variant="ghost" onClick={() => platform.openExternal(`${siteUrl}/plugins`)}>
              {language.t("settings.marketplace.openSite")}
            </Button>
          }
        >
          <Show
            when={props.installed}
            fallback={
              <Button size="small" variant="outline" disabled={props.busy !== undefined} onClick={props.onInstall}>
                {language.t(
                  props.busy === "install" ? "settings.marketplace.installing" : "settings.marketplace.install",
                )}
              </Button>
            }
          >
            <Button size="small" variant="ghost-danger" disabled={props.busy !== undefined} onClick={props.onRemove}>
              {language.t(props.busy === "remove" ? "settings.marketplace.removing" : "settings.marketplace.remove")}
            </Button>
          </Show>
        </Show>
        <Button size="small" variant="ghost" onClick={() => platform.openExternal(`${siteUrl}/plugins`)}>
          {language.t("settings.marketplace.openSite")}
        </Button>
      </div>
    </article>
  )
}

function SkillDetail(props: {
  skill: CatalogSkill
  installed: boolean
  busy: Busy["action"] | undefined
  onAdd: () => void
  onRemove: () => void
}) {
  const language = useLanguage()

  return (
    <article class="mkt-detail-body">
      <header class="mkt-detail-head">
        <span class="mkt-detail-icon">
          <Icon name="post-skill" />
        </span>
        <div class="mkt-detail-title">
          <h2>{props.skill.name}</h2>
          <p class="mkt-detail-publisher">{props.skill.publisher}</p>
        </div>
        <Badge variant="subtle">{language.t("settings.marketplace.kind.skill")}</Badge>
        <Show when={props.installed}>
          <Badge variant="accent">{language.t("settings.marketplace.installed")}</Badge>
        </Show>
      </header>
      <p class="mkt-detail-description">{props.skill.description ?? props.skill.summary}</p>
      <dl class="mkt-facts">
        <div>
          <dt>{language.t("settings.marketplace.fact.version")}</dt>
          <dd>v{props.skill.version}</dd>
        </div>
        <Show when={props.skill.categories.length > 0}>
          <div>
            <dt>{language.t("settings.marketplace.fact.categories")}</dt>
            <dd>{props.skill.categories.join(", ")}</dd>
          </div>
        </Show>
        <div>
          <dt>{language.t("settings.marketplace.fact.source")}</dt>
          <dd class="mkt-mono">{new URL(props.skill.source, siteUrl).host}</dd>
        </div>
      </dl>
      <p class="mkt-detail-note">{language.t("settings.marketplace.skillNote")}</p>
      <div class="mkt-detail-actions">
        <Show
          when={props.installed}
          fallback={
            <Button size="small" variant="outline" disabled={props.busy !== undefined} onClick={props.onAdd}>
              {language.t(props.busy === "install" ? "settings.marketplace.adding" : "settings.marketplace.add")}
            </Button>
          }
        >
          <Button size="small" variant="ghost-danger" disabled={props.busy !== undefined} onClick={props.onRemove}>
            {language.t(props.busy === "remove" ? "settings.marketplace.removing" : "settings.marketplace.remove")}
          </Button>
        </Show>
      </div>
    </article>
  )
}

function featuredFirst(left: CatalogPlugin, right: CatalogPlugin) {
  return Number(right.featured === true) - Number(left.featured === true) || left.name.localeCompare(right.name)
}

function searchText(item: CatalogPlugin | CatalogSkill) {
  return `${item.name} ${item.summary} ${item.publisher} ${item.categories.join(" ")}`.toLowerCase()
}
