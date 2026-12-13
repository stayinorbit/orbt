import type { PluginInfo } from "@opencode/client"
import type { SkillInfo } from "@opencode/client/promise"
import { Badge } from "@opencode/ui/badge"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Icon } from "@opencode/ui/icon"
import { Loader } from "@opencode/ui/loader"
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { pluginLabel } from "@/providers/catalog/plugin"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { fetchCatalog, installSpec, siteUrl, type CatalogPlugin } from "@/settings/marketplace/catalog"
import { DialogMarketplaceInstall } from "@/settings/marketplace/install-dialog"
import { usePluginList } from "@/settings/marketplace/use-plugin-list"
import { showToast } from "@/shell/notifications/toast"
import { builtinSkills } from "./builtin-catalog"
import { fetchSkills, skillSource, type CatalogSkill } from "./catalog"
import { DialogMarketplaceRemove } from "./dialog-remove"
import "./browser.css"

type Filter = "all" | "plugins" | "skills" | "yours"

type Listing =
  | { readonly kind: "plugin"; readonly id: string; readonly plugin: CatalogPlugin }
  | { readonly kind: "skill"; readonly id: string; readonly skill: CatalogSkill }
  | { readonly kind: "own-plugin"; readonly id: string; readonly plugin: PluginInfo }
  | { readonly kind: "own-skill"; readonly id: string; readonly skill: SkillInfo }

type Busy = { readonly id: string; readonly action: "install" | "remove" }

/**
 * The Marketplace as an extension browser: a searchable list beside a detail pane. What this machine holds comes
 * first, under "Yours": plugins loaded from a local path and skills on disk, removable from here. The registry the
 * site publishes follows: a plugin installs through the desktop plugin manager and a skill is a source URL the
 * server pulls.
 */
export function MarketplaceBrowser() {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const dialog = useDialog()
  const installed = usePluginList()
  const manager = () => platform.plugins?.manager

  const [plugins, setPlugins] = createSignal<readonly CatalogPlugin[]>([])
  const [skills, setSkills] = createSignal<readonly CatalogSkill[]>(builtinSkills)
  const [local, setLocal] = createSignal<readonly SkillInfo[]>([])
  const [sources, setSources] = createSignal<readonly string[]>()
  const [folder, setFolder] = createSignal<string>()
  const [loading, setLoading] = createSignal(true)
  const [offline, setOffline] = createSignal(false)
  const [view, setView] = createSignal<"browse" | "publish">("browse")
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
    setOffline(false)
    void Promise.allSettled([fetchCatalog(controller.signal), fetchSkills(controller.signal)]).then(
      ([pluginResult, skillResult]) => {
        if (controller.signal.aborted) return

        if (pluginResult.status === "fulfilled") setPlugins(pluginResult.value.toSorted(featuredFirst))

        // The registry wins for a skill it lists; the built-in ones fill in while it cannot be read.
        const published = skillResult.status === "fulfilled" ? skillResult.value : []
        setSkills([...published, ...builtinSkills.filter((skill) => !published.some((item) => item.id === skill.id))])

        setOffline(pluginResult.status === "rejected" && skillResult.status === "rejected")
        setLoading(false)
      },
    )
  })

  // The skill sources the global configuration declares, which is what an installed catalog skill means here.
  const readSources = () =>
    void sdk.api.config.get().then(
      (entries) => {
        const boundary = entries.findIndex((entry) => entry.type === "directory")
        const global = boundary === -1 ? entries : entries.slice(0, boundary)

        setSources(global.flatMap((entry) => (entry.type === "document" ? (entry.info.skills ?? []) : [])))

        // The global configuration's own folder is Orbt's, never OpenCode's; a skill someone writes belongs there.
        const directory = boundary === -1 ? undefined : entries[boundary]
        setFolder(directory?.type === "directory" ? join(directory.path, "skills") : undefined)
      },
      () => setSources(undefined),
    )

  // What this machine holds: the user's own skill folders, not the copies the server pulls from a source URL.
  const readLocal = () =>
    void sdk.api.skill.list().then(
      (result) => setLocal(result.data.filter(builtHere)),
      () => setLocal([]),
    )

  createEffect(() => readSources())
  createEffect(() => readLocal())
  onCleanup(sdk.event.on("config.updated", () => readSources()))
  onCleanup(sdk.event.on("skill.updated", () => readLocal()))

  const pluginInstalled = (plugin: CatalogPlugin) =>
    installed.list()?.find(
      (item) =>
        item.source.type === "package" &&
        (item.source.target === plugin.package || item.source.target.startsWith(`${plugin.package}@`)),
    )

  const skillInstalled = (skill: CatalogSkill) => sources()?.includes(skillSource(skill)) ?? false

  const mine = createMemo<Listing[]>(() => [
    ...(installed.list() ?? [])
      .filter((plugin) => plugin.source.type === "local")
      .map((plugin) => ({ kind: "own-plugin" as const, id: `own-plugin:${pluginLabel(plugin)}`, plugin })),
    ...local().map((skill) => ({ kind: "own-skill" as const, id: `own-skill:${skill.id}`, skill })),
  ])

  const catalog = createMemo<Listing[]>(() => [
    ...plugins().map((plugin) => ({ kind: "plugin" as const, id: `plugin:${plugin.id}`, plugin })),
    ...skills().map((skill) => ({ kind: "skill" as const, id: `skill:${skill.id}`, skill })),
  ])

  const matches = (items: Listing[]) => {
    const text = query().trim().toLowerCase()

    if (!text) return items

    return items.filter((item) => searchText(item).includes(text))
  }

  // A filter narrows both groups to the kinds it names; "Yours" hides the registry and "All" shows both.
  const allowed = (item: Listing) => {
    const current = filter()

    if (current === "yours") return item.kind.startsWith("own-")

    if (current === "plugins") return item.kind === "plugin" || item.kind === "own-plugin"

    if (current === "skills") return item.kind === "skill" || item.kind === "own-skill"

    return true
  }

  const listings = createMemo(() => matches([...mine(), ...catalog()].filter(allowed)))
  const localListings = createMemo(() => matches(mine().filter(allowed)))
  const remoteListings = createMemo(() => matches(catalog().filter(allowed)))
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

  // A local plugin leaves the global configuration through the bundled CLI, the same path an install uses.
  const removeOwnPlugin = (plugin: PluginInfo) => {
    const bridge = manager()

    if (!bridge || plugin.source.type !== "local") return
    const name = pluginName(plugin)

    setBusy({ id: `own-plugin:${pluginLabel(plugin)}`, action: "remove" })
    void bridge
      .uninstall(plugin.source.path)
      .then(
        () => report("remove", name),
        (cause: unknown) => report("remove", name, cause),
      )
      .finally(() => setBusy(undefined))
  }

  // A skill on disk is removable by deleting it; the server drops it from its registry and rescans the folder.
  const removeOwnSkill = (skill: SkillInfo) => {
    setBusy({ id: `own-skill:${skill.id}`, action: "remove" })
    void sdk.api.experimental.skill
      .remove({ skillID: skill.id })
      .then(
        () => {
          setLocal((current) => current.filter((item) => item.id !== skill.id))
          report("remove", skill.name)
        },
        (cause: unknown) => report("remove", skill.name, cause),
      )
      .finally(() => setBusy(undefined))
  }

  const confirmInstall = (plugin: CatalogPlugin) =>
    void dialog.show(() => <DialogMarketplaceInstall plugin={plugin} onConfirm={() => runPlugin(plugin, "install")} />)

  const confirmRemoveSkill = (skill: SkillInfo) =>
    void dialog.show(() => (
      <DialogMarketplaceRemove
        name={skill.name}
        path={skill.path}
        description={language.t("settings.marketplace.remove.skillDescription")}
        action={language.t("settings.marketplace.remove.skillAction")}
        onConfirm={() => removeOwnSkill(skill)}
      />
    ))

  const reveal = (path: string) => void platform.revealPath?.(path)

  const busyOf = (id: string) => (busy()?.id === id ? busy()?.action : undefined)

  const detail = (item: Listing) => {
    if (item.kind === "own-skill")
      return (
        <OwnSkillDetail
          skill={item.skill}
          busy={busyOf(item.id)}
          onReveal={() => reveal(skillFolder(item.skill.path))}
          onRemove={() => confirmRemoveSkill(item.skill)}
        />
      )

    if (item.kind === "own-plugin")
      return (
        <OwnPluginDetail
          plugin={item.plugin}
          manageable={!!manager()}
          busy={busyOf(item.id)}
          onReveal={() => item.plugin.source.type === "local" && reveal(item.plugin.source.path)}
          onRemove={() => removeOwnPlugin(item.plugin)}
        />
      )

    if (item.kind === "skill")
      return (
        <SkillDetail
          skill={item.skill}
          installed={skillInstalled(item.skill)}
          busy={busyOf(item.id)}
          onAdd={() => runSkill(item.skill, "install")}
          onRemove={() => runSkill(item.skill, "remove")}
        />
      )

    return (
      <PluginDetail
        plugin={item.plugin}
        installed={!!pluginInstalled(item.plugin)}
        manageable={!!manager()}
        busy={busyOf(item.id)}
        onInstall={() => confirmInstall(item.plugin)}
        onRemove={() => runPlugin(item.plugin, "remove")}
      />
    )
  }

  const installedState = (item: Listing) => {
    if (item.kind === "plugin") return !!pluginInstalled(item.plugin)

    if (item.kind === "skill") return skillInstalled(item.skill)

    return true
  }

  return (
    <div class="mkt">
      <header class="mkt-head">
        <h1 class="mkt-title">{language.t("settings.tab.marketplace")}</h1>
        <Show when={view() === "browse"}>
          <label class="mkt-search">
            <Icon name="magnifying-glass" />
            <input
              type="search"
              placeholder={language.t("settings.marketplace.search")}
              value={query()}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
        </Show>
        <Show when={view() === "browse"}>
          <Button size="small" variant="ghost" disabled={loading()} onClick={() => setAttempt((value) => value + 1)}>
            {language.t("settings.marketplace.refresh")}
          </Button>
        </Show>
        <Button
          size="small"
          variant={view() === "publish" ? "outline" : "ghost"}
          onClick={() => setView(view() === "publish" ? "browse" : "publish")}
        >
          {language.t(
            view() === "publish" ? "settings.marketplace.publish.back" : "settings.marketplace.publish.open",
          )}
        </Button>
      </header>
      {view() === "publish" ? (
        <PublishView
          folder={folder()}
          onReveal={() => {
            const target = folder()

            if (target) reveal(target)
          }}
        />
      ) : (
        <>
          <nav class="mkt-filters" aria-label={language.t("settings.marketplace.filters")}>
            <For each={["all", "plugins", "skills", "yours"] as const}>
              {(kind) => (
                <button
                  type="button"
                  data-active={filter() === kind ? "true" : undefined}
                  onClick={() => setFilter(kind)}
                >
                  {language.t(`settings.marketplace.filter.${kind}`)}
                </button>
              )}
            </For>
          </nav>
          <div class="mkt-roadmap">
            <h3>{language.t("settings.marketplace.roadmap.title")}</h3>
            <p>{language.t("settings.marketplace.roadmap.marketplace")}</p>
            <p>{language.t("settings.marketplace.roadmap.upcoming")}</p>
          </div>
          <Show when={offline()}>
            <div class="mkt-banner">
              <Icon name="circle-exclamation" />
              <span>
                {language.t("settings.marketplace.offline", { url: siteUrl })}
              </span>
              <Button size="small" variant="ghost" onClick={() => setAttempt((value) => value + 1)}>
                {language.t("common.retry")}
              </Button>
            </div>
          </Show>
          <div class="mkt-body">
            <div class="mkt-list">
              <Show when={loading()}>
                <div class="mkt-notice">
                  <Loader />
                  <span>{language.t("settings.marketplace.loading")}</span>
                </div>
              </Show>
              <Show when={localListings().length > 0 || filter() === "yours"}>
                <h2 class="mkt-group-title">{language.t("settings.marketplace.group.yours")}</h2>
                <p class="mkt-group-caption">{language.t("settings.marketplace.group.yoursHint")}</p>
                <For each={localListings()}>
                  {(item) => (
                    <ListingRow
                      item={item}
                      active={active()?.id === item.id}
                      installed={installedState(item)}
                      onSelect={() => setSelected(item.id)}
                    />
                  )}
                </For>
                <Show when={localListings().length === 0 && !query().trim()}>
                  <p class="mkt-notice">{language.t("settings.marketplace.empty.yours")}</p>
                </Show>
              </Show>
              <Show when={filter() !== "yours"}>
                <h2 class="mkt-group-title">{language.t("settings.marketplace.group.catalog")}</h2>
                <For each={remoteListings()}>
                  {(item) => (
                    <ListingRow
                      item={item}
                      active={active()?.id === item.id}
                      installed={installedState(item)}
                      onSelect={() => setSelected(item.id)}
                    />
                  )}
                </For>
              </Show>
              <Show when={!loading() && listings().length === 0}>
                <p class="mkt-notice">{language.t("settings.marketplace.noResults")}</p>
              </Show>
            </div>
            <section class="mkt-detail">
              <Show
                when={active()}
                fallback={<p class="mkt-notice">{language.t("settings.marketplace.detail.select")}</p>}
              >
                {(item) => detail(item())}
              </Show>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

/** How to publish, and where the folders Orbt reads live. The registry is a reviewed file on the site. */
function PublishView(props: { folder: string | undefined; onReveal: () => void }) {
  const language = useLanguage()
  const platform = usePlatform()

  return (
    <div class="mkt-publish">
      <article class="mkt-detail-body">
        <header class="mkt-detail-head">
          <span class="mkt-detail-icon">
            <Icon name="post-skill" />
          </span>
          <div class="mkt-detail-title">
            <h2>{language.t("settings.marketplace.publish.title")}</h2>
            <p class="mkt-detail-publisher">{language.t("settings.marketplace.publish.intro")}</p>
          </div>
        </header>

        <section class="mkt-publish-section">
          <h3>{language.t("settings.marketplace.publish.skill.title")}</h3>
          <ol>
            <li>{language.t("settings.marketplace.publish.skill.make")}</li>
            <li>{language.t("settings.marketplace.publish.skill.use")}</li>
            <li>{language.t("settings.marketplace.publish.skill.share")}</li>
          </ol>
          <Show when={props.folder}>
            {(folder) => (
              <div class="mkt-publish-folder">
                <code>{folder()}</code>
                <Button size="small" variant="ghost" onClick={props.onReveal}>
                  {language.t("settings.marketplace.reveal")}
                </Button>
              </div>
            )}
          </Show>
        </section>

        <section class="mkt-publish-section">
          <h3>{language.t("settings.marketplace.publish.plugin.title")}</h3>
          <ol>
            <li>{language.t("settings.marketplace.publish.plugin.package")}</li>
            <li>{language.t("settings.marketplace.publish.plugin.list")}</li>
          </ol>
          <div class="mkt-detail-actions">
            <Button size="small" variant="outline" onClick={() => platform.openExternal(`${siteUrl}/plugins/admin`)}>
              {language.t("settings.marketplace.publish.plugin.form")}
            </Button>
            <Button size="small" variant="ghost" onClick={() => platform.openExternal(`${siteUrl}/plugins`)}>
              {language.t("settings.marketplace.openSite")}
            </Button>
          </div>
        </section>

        <section class="mkt-publish-section">
          <h3>{language.t("settings.marketplace.publish.folders.title")}</h3>
          <dl class="mkt-facts">
            <div>
              <dt>{language.t("settings.marketplace.publish.folders.skills")}</dt>
              <dd class="mkt-mono">{props.folder ?? "~/.config/orbt/skills"}</dd>
            </div>
            <div>
              <dt>{language.t("settings.marketplace.publish.folders.project")}</dt>
              <dd class="mkt-mono">{".orbt/skills"}</dd>
            </div>
          </dl>
          <p class="mkt-detail-note">{language.t("settings.marketplace.publish.folders.note")}</p>
        </section>
      </article>
    </div>
  )
}

function ListingRow(props: { item: Listing; active: boolean; installed: boolean; onSelect: () => void }) {
  const language = useLanguage()

  const plugin = () => props.item.kind === "plugin" || props.item.kind === "own-plugin"

  const name = () => {
    if (props.item.kind === "plugin") return props.item.plugin.name

    if (props.item.kind === "skill") return props.item.skill.name

    if (props.item.kind === "own-plugin") return pluginName(props.item.plugin)

    return props.item.skill.name
  }

  const summary = () => {
    if (props.item.kind === "plugin") return props.item.plugin.summary

    if (props.item.kind === "skill") return props.item.skill.summary

    if (props.item.kind === "own-plugin")
      return props.item.plugin.source.type === "local" ? props.item.plugin.source.path : ""

    return props.item.skill.description ?? props.item.skill.path
  }

  const meta = () => {
    if (props.item.kind === "plugin") return `${props.item.plugin.publisher} · v${props.item.plugin.version}`

    if (props.item.kind === "skill") return `${props.item.skill.publisher} · v${props.item.skill.version}`

    return language.t(
      props.item.kind === "own-plugin" ? "settings.marketplace.kind.plugin" : "settings.marketplace.kind.skill",
    )
  }

  return (
    <button type="button" class="mkt-row" data-selected={props.active ? "true" : undefined} onClick={props.onSelect}>
      <span class="mkt-row-icon">
        <Icon name={plugin() ? "extensions" : "post-skill"} />
      </span>
      <span class="mkt-row-text">
        <span class="mkt-row-name">
          <bdi dir="ltr">{name()}</bdi>
          <Show when={props.installed}>
            <span class="mkt-row-installed">{language.t("settings.marketplace.installed")}</span>
          </Show>
        </span>
        <span class="mkt-row-summary">{summary()}</span>
        <span class="mkt-row-meta">{meta()}</span>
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

/** A plugin loaded from a path on this machine, shown with the files it came from and where it runs. */
function OwnPluginDetail(props: {
  plugin: PluginInfo
  manageable: boolean
  busy: Busy["action"] | undefined
  onReveal: () => void
  onRemove: () => void
}) {
  const language = useLanguage()
  const path = () => (props.plugin.source.type === "local" ? props.plugin.source.path : "")

  const features = () =>
    Object.entries(props.plugin.features ?? {})
      .filter(([, enabled]) => enabled)
      .map(([feature]) => language.t(`settings.marketplace.feature.${feature}`))

  return (
    <article class="mkt-detail-body">
      <header class="mkt-detail-head">
        <span class="mkt-detail-icon">
          <Icon name="extensions" />
        </span>
        <div class="mkt-detail-title">
          <h2>{pluginName(props.plugin)}</h2>
          <p class="mkt-detail-publisher">{language.t("settings.marketplace.localPlugin")}</p>
        </div>
        <Badge variant="accent">{language.t("settings.marketplace.installed")}</Badge>
      </header>
      <dl class="mkt-facts">
        <div>
          <dt>{language.t("settings.marketplace.fact.path")}</dt>
          <dd class="mkt-mono">{path()}</dd>
        </div>
        <Show when={features().length > 0}>
          <div>
            <dt>{language.t("settings.marketplace.fact.features")}</dt>
            <dd>{features().join(", ")}</dd>
          </div>
        </Show>
        <Show when={props.plugin.state.status === "failed"}>
          <div>
            <dt>{language.t("settings.marketplace.fact.state")}</dt>
            <dd>{props.plugin.state.status === "failed" ? props.plugin.state.error : ""}</dd>
          </div>
        </Show>
      </dl>
      <p class="mkt-detail-note">{language.t("settings.marketplace.localPluginNote")}</p>
      <div class="mkt-detail-actions">
        <Button size="small" variant="ghost" onClick={props.onReveal}>
          {language.t("settings.marketplace.reveal")}
        </Button>
        <Show
          when={props.manageable}
          fallback={<p class="mkt-detail-note">{language.t("settings.marketplace.desktopOnly")}</p>}
        >
          <Button size="small" variant="ghost-danger" disabled={props.busy !== undefined} onClick={props.onRemove}>
            {language.t(props.busy === "remove" ? "settings.marketplace.removing" : "settings.marketplace.remove")}
          </Button>
        </Show>
      </div>
    </article>
  )
}

/** A skill folder on this machine. Removing it deletes the files, so the confirmation says so first. */
function OwnSkillDetail(props: {
  skill: SkillInfo
  busy: Busy["action"] | undefined
  onReveal: () => void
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
          <p class="mkt-detail-publisher">{language.t("settings.marketplace.localSkill")}</p>
        </div>
        <Badge variant="accent">{language.t("settings.marketplace.installed")}</Badge>
      </header>
      <Show when={props.skill.description}>
        {(description) => <p class="mkt-detail-description">{description()}</p>}
      </Show>
      <dl class="mkt-facts">
        <div>
          <dt>{language.t("settings.marketplace.fact.path")}</dt>
          <dd class="mkt-mono">{props.skill.path}</dd>
        </div>
      </dl>
      <p class="mkt-detail-note">{language.t("settings.marketplace.localSkillNote")}</p>
      <div class="mkt-detail-actions">
        <Button size="small" variant="ghost" onClick={props.onReveal}>
          {language.t("settings.marketplace.reveal")}
        </Button>
        <Button size="small" variant="ghost-danger" disabled={props.busy !== undefined} onClick={props.onRemove}>
          {language.t(props.busy === "remove" ? "settings.marketplace.removing" : "settings.marketplace.remove")}
        </Button>
      </div>
    </article>
  )
}

function featuredFirst(left: CatalogPlugin, right: CatalogPlugin) {
  return Number(right.featured === true) - Number(left.featured === true) || left.name.localeCompare(right.name)
}

function searchText(item: Listing) {
  if (item.kind === "plugin") return `${item.plugin.name} ${item.plugin.summary} ${item.plugin.publisher}`.toLowerCase()

  if (item.kind === "skill") return `${item.skill.name} ${item.skill.summary} ${item.skill.publisher}`.toLowerCase()

  if (item.kind === "own-plugin")
    return `${pluginName(item.plugin)} ${item.plugin.source.type === "local" ? item.plugin.source.path : ""}`.toLowerCase()

  return `${item.skill.name} ${item.skill.id} ${item.skill.description ?? ""} ${item.skill.path}`.toLowerCase()
}

/** A skill's path is its SKILL.md, so revealing it opens the folder that holds the rest of the skill. */
function skillFolder(file: string) {
  return file.replace(/[\\/][^\\/]+$/, "") || file
}

/** Appends a path segment with the separator the path already uses: the server reports Windows paths as-is. */
function join(base: string, name: string) {
  const trimmed = base.replace(/[\\/]+$/, "")

  return `${trimmed}${trimmed.match(/[\\/](?=[^\\/]*$)/)?.[0] ?? "/"}${name}`
}

/** The id is the plugin's name; a plugin without one is named by the folder it was loaded from. */
function pluginName(plugin: PluginInfo) {
  if (plugin.id) return plugin.id

  if (plugin.source.type === "local")
    return plugin.source.path.split(/[\\/]/).filter(Boolean).at(-1) ?? plugin.source.path

  return plugin.source.type
}

/**
 * A skill the server pulled from a configured source lives in the skills cache under a hash directory, so a skill
 * outside that cache is a folder on this machine. Skills a plugin provides in memory use a skill URI and are built in.
 */
function builtHere(skill: SkillInfo) {
  if (skill.path.startsWith("skill://")) return false

  return !/[\\/]skills[\\/][0-9a-f]{40}[\\/]/.test(skill.path)
}
