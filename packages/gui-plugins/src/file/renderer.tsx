import {
  batch,
  createMemo,
  createSignal,
  lazy,
  on,
  onCleanup,
  Show,
  Suspense,
  untrack,
  type ParentProps,
} from "solid-js"
import { createStore, produce, unwrap } from "solid-js/store"
import { Icon } from "@opencode/ui/icon"
import { encodeFilePath, getFilename } from "@opencode/util/path"
import {
  Command,
  ComposerPill,
  createKeyed,
  bindPlugin,
  LinkHandler,
  MenuItem,
  SettingsPage,
  Slot,
  Style,
  usePanel,
  type Files,
  type LineRange,
  type Link,
  type OpenOptions,
  type MountedSession,
  type SessionScreen,
  type ServerRef,
  type Plugin,
} from "@opencode/plugin/gui"
import { artifactKind } from "@opencode/util/artifact"
import { uuid } from "@opencode/util/uuid"
import { resolveArtifactPath } from "./artifact"
import { FileContext, type FileDraft, type FileShared } from "./context"
import type { ChangeStore } from "./agent-changes"
import {
  FileTree,
  OpenInApp,
  type FileListProps,
  type FileTreeProps,
  type OpenInAppProps,
} from "@opencode/plugin/gui/file"
import File, { fileTreeToggleCommand } from "./index"
import { FileVisual } from "./label"
import {
  createLinkExistsState,
  linkExistsAnswer,
  transitionLinkExists,
  type LinkExistsEvent,
  type LinkExistsState,
} from "./link-exists-machine"
import {
  createLinkOpenState,
  transitionLinkOpen,
  type LinkOpenEffect,
  type LinkOpenEvent,
  type LinkResolution,
  type LinkRoute,
} from "./link-open-machine"
import {
  createOpenInAppState,
  isOpenAppInstalled,
  isOpenInAppLaunching,
  transitionOpenInApp,
  type OpenInAppEffect,
  type OpenInAppEvent,
} from "./open-in-app-machine"
import { fileTabId, fileTabParent, fileTabPath, isFileTab, openInAppParentPath, workspaceFileUrl } from "./path"
import {
  createPickerState,
  pickerBrowsing,
  pickerFilterText,
  pickerFocusRequest,
  transitionPicker,
  type PickerEvent,
} from "./picker-machine"
import tabStyles from "./tabs.css?inline"
import { onIdle, BuiltinPanel, BuiltinSlot, type BuiltinPanelTab } from "@opencode/plugin/gui/builtin"
import { Browser } from "@opencode/plugin/gui/browser"
import { Changes } from "@opencode/plugin/gui/review"

const OPEN = "open"

const isLauncher = (id: string) => id === OPEN || id.startsWith(`${OPEN}:`)

const GROUP = "browser"

const TABPANEL = "session-side-panel-file-browser-tabpanel"

const HANDOFF_SESSIONS = 40

const DEFAULT_LINE_HEIGHT = 24

type Handoff = { sessions: Record<string, Record<string, LineRange | null>> }

type StyleLoad = { loaded?: Promise<void> }

/** The pending "Open file" focus request's timeout. */
type FocusTimer = { handle?: ReturnType<typeof setTimeout> }

/** A link click's work in flight: its controller and timeout, and the screen it was clicked on. */
type LinkAttempt = { controller: AbortController; timer: ReturnType<typeof setTimeout>; screen: SessionScreen }

/** One link existence check in flight; `settle` answers the renders waiting on `result`. */
type LinkCheck = {
  controller: AbortController
  timer: ReturnType<typeof setTimeout>
  result: Promise<boolean>
  settle: (exists: boolean) => void
}

/** The link existence cache of one screen and server connection, and its checks in flight. */
type LinkChecks = { state: LinkExistsState; inFlight: Map<number, LinkCheck> }

const setup: Plugin.Setup<typeof File> = (ctx) => {
  const sessions = ctx.sessions
  const layout = ctx.layout
  const storage = ctx.storage
  const desktop = ctx.desktop
  const [handoff, setHandoff] = storage.memory<Handoff>("handoff", { initial: { sessions: {} } })
  const preference = desktop ? ctx.stores.app : undefined
  const [openInApp, setOpenInApp] = createSignal(createOpenInAppState())
  const openInAppTimers = new Map<number, ReturnType<typeof setTimeout>>()

  const [machines, setMachines] = createStore({ linkOpen: createLinkOpenState(), picker: createPickerState() })

  const revealListeners = new Map<string, Set<() => void>>()
  const linkAttempts = new Map<number, LinkAttempt>()
  const focusTimer: FocusTimer = {}

  // Tab objects per session screen, which stays while it routes another session, reused so neither strip updates nor a
  // session switch rebuild a trigger. `close` prunes them.
  const tabs = new WeakMap<SessionScreen, Map<string, BuiltinPanelTab>>()

  const tabsOf = (screen: SessionScreen) => {
    const existing = tabs.get(screen)

    if (existing) return existing

    const created = new Map<string, BuiltinPanelTab>()

    tabs.set(screen, created)

    return created
  }

  // Text being edited, keyed by session and path. The editor view writes it; the tab label and close hook read it.
  const [draftState, setDraftState] = createStore<Record<string, FileDraft>>({})
  const draftKey = (session: string, path: string) => `${session}\n${path}`

  const draft: FileShared["draft"] = {
    get: (session, path) => draftState[draftKey(session, path)],
    dirty: (session, path) => {
      const entry = draftState[draftKey(session, path)]

      return !!entry && entry.text !== entry.saved
    },
    set: (session, path, text, saved) => setDraftState(draftKey(session, path), { text, saved }),
    clear: (session, path) => {
      const key = draftKey(session, path)
      setDraftState(produce((state) => delete state[key]))
    },
    async save(session, screen, path) {
      const entry = draftState[draftKey(session.key, path)]

      if (!entry || entry.text === entry.saved) return true

      try {
        await session.server.client.experimental.file.write({
          path,
          location: { directory: screen.file.root },
          payload: new TextEncoder().encode(entry.text),
        })

        if (ctx.signal.aborted) return false

        await screen.file.sync(path, { force: true, silent: true })
        draft.set(session.key, path, entry.text, entry.text)

        return true
      } catch {
        if (!ctx.signal.aborted) ctx.toast.show({ variant: "error", title: ctx.t("common.requestFailed") })

        return false
      }
    },
  }

  // The file tab each session screen last selected, for reloads the side panel does not see.
  const focused = new WeakMap<SessionScreen, string>()

  // The launcher each session screen opened last. Launchers are transient, so `layout.stored` never lists them and the
  // toggle could neither reuse nor close the one it opened.
  const launchers = new WeakMap<SessionScreen, string>()

  const key = (files: Files, path: string) => `file:${fileTabId(files, path)}`

  const active = (session: MountedSession, id: string) => {
    const state = layout.state(`file:${id}`, session)

    return state === "active" || state === "visible"
  }

  const dispatchPicker = (event: PickerEvent) => {
    // Renders read the filters; a dispatch from one must not subscribe it to every change.
    const previous = untrack(() => unwrap(machines.picker))
    const next = transitionPicker(previous, event)

    if (next.state !== previous) setMachines(produce((draft) => void (draft.picker = next.state)))

    next.effects.forEach((effect) => {
      clearTimeout(focusTimer.handle)
      focusTimer.handle =
        effect.type === "start-focus-timer"
          ? setTimeout(() => dispatchPicker({ type: "focus.ended", request: effect.request }), effect.timeoutMs)
          : undefined
    })
  }

  const dispatchOpenInApp = (event: OpenInAppEvent) => {
    const next = transitionOpenInApp(untrack(openInApp), event)

    setOpenInApp(next.state)
    next.effects.forEach(runOpenInApp)
  }

  const runOpenInApp = (effect: OpenInAppEffect) => {
    if (effect.type === "clear-timer") {
      clearTimeout(openInAppTimers.get(effect.attempt))
      openInAppTimers.delete(effect.attempt)

      return
    }

    if (effect.type === "toast-failed") {
      ctx.toast.show({ variant: "error", title: ctx.t("common.requestFailed"), description: effect.error })

      return
    }

    const attempt = effect.attempt

    if (effect.type === "check-app") {
      const openWith = effect.openWith
      const drop = () => dispatchOpenInApp({ type: "app.check-dropped", attempt, openWith })

      openInAppTimers.set(attempt, setTimeout(drop, effect.timeoutMs))
      void Promise.try(() => desktop?.installed(openWith)).then(
        (installed) => dispatchOpenInApp({ type: "app.checked", attempt, openWith, installed: Boolean(installed) }),
        drop,
      )

      return
    }

    openInAppTimers.set(
      attempt,
      setTimeout(() => dispatchOpenInApp({ type: "launch.timed-out", attempt }), effect.timeoutMs),
    )
    const target = effect.target

    void Promise.try(() => {
      if (!desktop) throw new Error(ctx.t("common.requestFailed"))

      if (!effect.reveal) return desktop.launch(target, effect.openWith)

      return desktop
        .reveal(target)
        .then((revealed) => (revealed ? undefined : desktop.launch(openInAppParentPath(target))))
    }).then(
      () => dispatchOpenInApp({ type: "launch.succeeded", attempt }),
      (cause: unknown) =>
        dispatchOpenInApp({
          type: "launch.failed",
          attempt,
          error: cause instanceof Error ? cause.message : String(cause),
        }),
    )
  }

  // Opens on the session screen, whose file model serves the routed session `session` is.
  const open = (session: MountedSession, path: string, options?: OpenOptions) => {
    const screen = ctx.screen.current()

    if (!screen) return

    // Not batched: the mobile tab strip must register the new tab before it leaves the browser, or Kobalte falls back
    // to the first tab and reselects it.
    layout.open(key(screen.file, path), session, options)
    dispatchPicker({ type: "file.opened", sessionKey: session.key })
    void screen.file.sync(path)
  }

  const applySelection = (session: MountedSession, files: Files, path: string, selection: LineRange | undefined) => {
    if (!selection || artifactKind(path) !== "text") return

    const tabKey = key(files, path)
    const existing = layout.scroll.get(session, tabKey)

    files.selection.set(path, selection)
    layout.scroll.set(session, tabKey, {
      x: existing?.x ?? 0,
      y: Math.max(0, (selection.start - 4) * DEFAULT_LINE_HEIGHT),
    })
    shared.reveal.run(session.key, path)
  }

  // Reuses the selected launcher; otherwise wide screens add another one beside the open tabs, so several can stay
  // open. Narrow screens never store a launcher, so they keep the one.
  const openPicker = (session: MountedSession, query: string, options?: OpenOptions & { another?: boolean }) => {
    const screen = ctx.screen.current()
    const tracked = screen && !options?.another ? launchers.get(screen) : undefined

    const selected =
      (tracked && active(session, tracked) ? tracked : undefined) ??
      (options?.another
        ? undefined
        : layout.stored(session).find((id) => isLauncher(id) && active(session, id)))

    const narrow = layout.narrow()
    const tab = selected ?? (narrow ? OPEN : `${OPEN}:${uuid()}`)

    batch(() => {
      if (screen && !narrow) launchers.set(screen, tab)
      // Before the tab opens, so selecting the launcher keeps the focus request for its filter input.
      dispatchPicker({
        type: "picker.opened",
        sessionKey: session.key,
        query,
        target: narrow ? { kind: "mobile" } : { kind: "launcher", tabId: tab },
        background: Boolean(options?.background),
      })

      if (selected || narrow) layout.open(`file:${tab}`, session, { tab: "preview", background: options?.background })
      else layout.open(`file:${tab}`, session, { tab: "select" })

      if (!options?.background && narrow && !layout.side.opened(session)) layout.side.toggle(session)
    })
  }

  const shared: FileShared = {
    changes: ctx.use(Changes),
    browser: ctx.use(Browser),
    filter: {
      get: (session) => pickerFilterText(machines.picker, session),
      set: (session, value) => dispatchPicker({ type: "filter.changed", sessionKey: session, text: value }),
      browsing: (session) => pickerBrowsing(machines.picker, session),
      setBrowsing: (session, value) => dispatchPicker({ type: "browsing.set", sessionKey: session, browsing: value }),
      focusRequest: (view) => pickerFocusRequest(machines.picker, view),
      focused: (request) => dispatchPicker({ type: "focus.ended", request }),
    },
    app: preference && {
      current: () => preference.value.app,
      set: (app) =>
        preference.update((draft) => {
          draft.app = app
        }),
    },
    openInApp: {
      check: (openWith) => dispatchOpenInApp({ type: "apps.requested", openWith }),
      installed: (openWith) => isOpenAppInstalled(openInApp(), openWith),
      opening: () => isOpenInAppLaunching(openInApp()),
      launch: (input) => dispatchOpenInApp({ type: "launch.requested", ...input }),
    },
    handoff: {
      get: (session, path) => handoff.sessions[session]?.[path],
      set: (session, files) =>
        setHandoff((draft) => {
          delete draft.sessions[session]
          draft.sessions[session] = files
          const keys = Object.keys(draft.sessions)

          keys.slice(0, Math.max(0, keys.length - HANDOFF_SESSIONS)).forEach((item) => delete draft.sessions[item])
        }),
    },
    draft,
    reveal: {
      register(session, path, run) {
        const targetKey = `${session}\n${path}`
        const set = revealListeners.get(targetKey) ?? new Set()
        set.add(run)
        revealListeners.set(targetKey, set)

        return () => {
          set.delete(run)

          if (set.size === 0) revealListeners.delete(targetKey)
        }
      },
      run(session, path) {
        revealListeners.get(`${session}\n${path}`)?.forEach((fn) => fn())
      },
    },
    active,
    open,
  }

  const FileProvider = (props: ParentProps) => (
    <FileContext.Provider value={shared}>{props.children}</FileContext.Provider>
  )

  // Tab trigger styles render with the strip, before any panel chunk loads.
  ctx.add(Style, tabStyles)

  const style: StyleLoad = {}

  const styled = <T,>(module: Promise<T>) => {
    style.loaded ??= import("./styles").then((css) => void ctx.add(Style, css.default))

    return Promise.all([module, style.loaded]).then(([value]) => value)
  }

  const FileBrowser = lazy(() => styled(import("./browser")))
  const MobileFiles = lazy(() => styled(import("./mobile")))
  const Tree = lazy(() => styled(import("./pierre-tree")))
  const List = lazy(() => styled(import("./list")))

  onCleanup(
    onIdle(() => {
      void import("./pierre-tree")
      void FileBrowser.preload()
      void Tree.preload()
      void List.preload()
      void import("./resolve-link")

      if (layout.narrow()) void MobileFiles.preload()
    }),
  )

  const launcher = (id: string): BuiltinPanelTab => ({
    id,
    get title() {
      return ctx.t("command.open")
    },
    label: () => (
      <div class="flex items-center gap-1.5">
        <Icon name="file-tree" size="small" />
        <span>{ctx.t("command.open")}</span>
      </div>
    ),
    draggable: false,
    transient: true,
    group: GROUP,
    dom: { panel: TABPANEL },
  })

  const fileTab = (files: Files, id: string): BuiltinPanelTab => {
    const path = () => fileTabPath(files, id)
    const missing = () => files.missing(path())

    return {
      id,
      get title() {
        const name = getFilename(path())

        return missing() ? ctx.t("tab.notFound", { name }) : name
      },
      label: (state) => {
        const siblings = () =>
          ctx.layout
            .stored(state.session)
            .filter(isFileTab)
            .map((tabId) => fileTabPath(files, tabId))

        return (
          <FileVisual
            path={path()}
            parent={fileTabParent(path(), siblings())}
            temporary={state.preview}
            notFound={missing()}
            dirty={draft.dirty(state.session.key, path())}
            dirtyLabel={ctx.t("view.unsaved")}
          />
        )
      },
      get missing() {
        return missing()
      },
      get file() {
        return path()
      },
      async beforeClose(input) {
        const target = path()

        if (!target || !draft.dirty(input.session.key, target)) return true

        const choice = await ctx.dialogs.select({
          title: ctx.t("close.title", { name: getFilename(target) }),
          options: [
            { value: "save", title: ctx.t("close.save"), description: ctx.t("close.save.description") },
            { value: "discard", title: ctx.t("close.discard"), description: ctx.t("close.discard.description") },
          ],
        })

        if (choice === "save") return draft.save(input.session, input.screen, target)

        if (choice === "discard") {
          draft.clear(input.session.key, target)

          return true
        }

        return false
      },
      group: GROUP,
      // A gone selection falls back to the first file tab.
      fallback: true,
      dom: { panel: TABPANEL },
    }
  }

  // The tree mounts on the side region; the session screen keeps it on the start side of the row.
  const region = "side"

  ctx.add(BuiltinPanel, {
    id: "main",
    region,
    legacy: { "open-file": OPEN },
    // Older builds stored some files as absolute paths; one file is one tab once the workspace root is known.
    // Resolves the stored URL once and encodes the result, so an encoded name such as a%23b.txt stays one file.
    normalize: (input) =>
      isFileTab(input.id) && input.screen.file.ready()
        ? `//${encodeFilePath(fileTabPath(input.screen.file, input.id))}`
        : input.id,
    mobile: {
      get title() {
        return ctx.t("mobile.title")
      },
      order: 20,
      kind: "menu",
      icon: "folder",
    },
    list(input) {
      return input.open.flatMap((id) => {
        if (!isLauncher(id) && !isFileTab(id)) return []

        const cache = tabsOf(input.screen)
        const existing = cache.get(id)

        if (existing) return [existing]

        const created = isLauncher(id) ? launcher(id) : fileTab(input.screen.file, id)

        cache.set(id, created)

        return [created]
      })
    },
    close(input) {
      tabs.get(input.screen)?.delete(input.tab.id)

      if (isLauncher(input.tab.id))
        dispatchPicker({ type: "launcher.closed", sessionKey: input.session.key, tabId: input.tab.id })

      if (isFileTab(input.tab.id)) input.screen.file.unwatch(fileTabPath(input.screen.file, input.tab.id))
    },
    render: (props) => {
      const panel = usePanel()

      return (
        <FileProvider>
          <Suspense>
            <Show
              when={panel.placement() === "mobile"}
              fallback={<FileBrowser tab={() => props.tab} session={props.session} screen={props.screen} />}
            >
              <MobileFiles session={props.session} screen={props.screen} />
            </Show>
          </Suspense>
        </FileProvider>
      )
    },
    focus(input) {
      if (!isFileTab(input.tab.id)) return

      // A file the user selects on a wide screen is what the narrow-screen view shows too, not the browser. Narrow
      // screens skip this: their side region falls back to a file tab while the launcher opens.
      if (!input.restored && !layout.narrow()) dispatchPicker({ type: "file.opened", sessionKey: input.session.key })

      focused.set(input.screen, input.tab.id)
      void input.screen.file.sync(fileTabPath(input.screen.file, input.tab.id), { silent: true })
    },
  })

  const browse = () => {
    const session = sessions.current()

    if (session) openPicker(session, shared.filter.get(session.key))
  }

  // (Open-folder auto-sidebar removed: trigger was unreliable; revisit with a generic intent signal.)

  const mac = /(Mac|iPhone|iPad)/.test(navigator.platform)

  ctx.add(
    Command,
    (): Command => ({
      id: "browse",
      title: ctx.t("command.open"),
      group: ctx.t("command.category.view"),
      bind: mac ? "ctrl+meta+p" : "ctrl+alt+p",
      editable: true,
      enabled: !!sessions.current(),
      run: browse,
    }),
  )

  // A new tab always offers another launcher, however many are open.
  ctx.add(
    MenuItem,
    (): MenuItem => ({
      menu: "session.panel",
      id: "open",
      title: ctx.t("command.open"),
      icon: "file-tree",
      keybind: "file.browse",
      order: 30,
      run: () => {
        const session = sessions.current()

        if (session) openPicker(session, "", { another: true })
      },
    }),
  )

  const toggleTree = () => {
    const session = sessions.current()

    if (!session) return

    const screen = ctx.screen.current()
    const tracked = screen ? launchers.get(screen) : undefined

    // The launcher the plugin opened stays in the strip unlisted, so showing or closing it is the only way back to it.
    if (tracked && layout.state(`file:${tracked}`, session) !== "closed")
      return layout.toggle(`file:${tracked}`, session)

    // A shown file tab hides with its pane; anything else brings the tree up.
    const shown = layout
      .stored(session)
      .find((id) => (isLauncher(id) || isFileTab(id)) && layout.state(`file:${id}`, session) === "visible")

    if (shown) return layout.hide(`file:${shown}`, session)
    openPicker(session, shared.filter.get(session.key), { background: true })
  }

  ctx.add(
    Command,
    (): Command => ({
      ...fileTreeToggleCommand,
      title: ctx.t("command.toggle"),
      group: ctx.t("command.category.view"),
      editable: true,
      enabled: !!sessions.current(),
      run: toggleTree,
    }),
  )

  ctx.add(
    Command,
    (): Command => ({
      id: "ghost-text",
      title: ctx.t("command.ghost.toggle"),
      group: ctx.t("command.category.view"),
      keywords: "autocomplete completion copilot ai suggestion ghost text",
      editable: true,
      run: () => {
        ctx.stores.editor.update((preferences) => {
          preferences.ghostText = !preferences.ghostText
        })
      },
    }),
  )

  const EditorSettings = lazy(() => import("./editor-settings"))
  // The page is small; load it while idle so Settings opens without a blank page.
  onCleanup(onIdle(() => void EditorSettings.preload()))

  const AgentReviewHeader = lazy(() => import("./agent-review-header"))
  const AgentReviewPill = lazy(() => import("./agent-review-pill"))

  // Above the composer, where the user reads and answers the agent: the same review, without opening a file first.
  ctx.add(ComposerPill, {
    id: "agent-changes",
    order: -10,
    show: (input) => {
      // SAFETY: the declared session store's persisted handle has the same value/update shape as ChangeStore.
      const store = ctx.stores.changes(input.session) as ChangeStore
      const activity = store.value?.activity

      if (activity)
        return {
          label: ctx.t(activity.kind === "delete" ? "view.agentChange.deleting" : "view.agentChange.writing"),
          icon: "code-lines",
          tone: "warning",
        }

      const count = store.value?.files.length ?? 0

      if (count === 0) return

      return {
        label: `${ctx.t("view.agentChange.review")} · ${count}`,
        icon: "review",
        tone: "warning",
        title: ctx.t("view.agentChange.reviewTitle"),
      }
    },
    menu: (input) => (
      <FileProvider>
        <AgentReviewPill session={input.session} screen={input.screen} close={input.close} />
      </FileProvider>
    ),
  })

  ctx.add(Slot, {
    at: "session.header",
    order: 30,
    render: (input) => (
      <FileProvider>
        <AgentReviewHeader
          session={input.session}
          screen={input.screen}
          active={input.active}
          compact={input.compact}
        />
      </FileProvider>
    ),
  })

  ctx.add(SettingsPage, {
    id: "editor",
    icon: "code-slash",
    get title() {
      return ctx.t("settings.editor.title")
    },
    get entries() {
      return [
        {
          id: "settings-editor-ghost-text",
          title: ctx.t("settings.editor.ghostText.title"),
          description: ctx.t("settings.editor.ghostText.description"),
          keywords: "completion autocomplete suggestion copilot ghost text",
        },
        {
          id: "settings-editor-completion-model",
          title: ctx.t("settings.editor.completionModel.title"),
          description: ctx.t("settings.editor.completionModel.description"),
          keywords: "completion autocomplete model provider",
        },
        {
          id: "settings-editor-completion-history",
          title: ctx.t("settings.editor.history.title"),
          description: ctx.t("settings.editor.history.description"),
          keywords: "completion autocomplete history log requests",
        },
      ]
    },
    render: () => (
      <Suspense>
        <EditorSettings />
      </Suspense>
    ),
  })

  const OpenInAppButton = lazy(() => import("./open-in-app"))

  const OpenInAppMenuItem = lazy(() =>
    import("./open-in-app").then((module) => ({ default: module.OpenInAppMenuItem })),
  )

  if (desktop) {
    onCleanup(
      onIdle(() => {
        void OpenInAppButton.preload()
        void OpenInAppMenuItem.preload()
      }),
    )
    ctx.add(BuiltinSlot, {
      at: "session.location.path.menu",
      render: (input) => (
        <FileProvider>
          <Suspense>
            <OpenInAppMenuItem session={input.session} />
          </Suspense>
        </FileProvider>
      ),
    })
  }

  ctx.provide(OpenInApp, {
    Button: bindPlugin((props: OpenInAppProps) => (
      <Show when={desktop}>
        <FileProvider>
          <Suspense>
            <OpenInAppButton session={props.session} screen={props.screen} />
          </Suspense>
        </FileProvider>
      </Show>
    )),
  })

  // The review panel lists its changed files with the browser's tree; it renders under this plugin, on the
  // session screen's file model.
  ctx.provide(FileTree, {
    Tree: bindPlugin((props: FileTreeProps) => (
      <FileProvider>
        <Suspense>
          <Tree
            session={props.session}
            screen={props.screen}
            allowed={props.allowed}
            kinds={props.kinds}
            labels={props.labels}
            draggable={false}
            contextMenu={props.contextMenu}
            active={props.active}
            onFileClick={(node) => props.onFileClick(node.path)}
          />
        </Suspense>
      </FileProvider>
    )),
    List: bindPlugin((props: FileListProps) => (
      <FileProvider>
        <Suspense>
          <List
            session={props.session}
            screen={props.screen}
            files={props.files}
            kinds={props.kinds}
            active={props.active}
            highlighted={props.highlighted}
            onFileClick={(path) => props.onFileClick(path)}
          />
        </Suspense>
      </FileProvider>
    )),
  })

  /**
   * Turn a link into a path the file model can load: workspace-relative when it is under the root,
   * otherwise absolute. Relative links resolve against `base`; ones that climb past the root
   * become absolute too, so a `../../shared/report.pdf` still opens.
   */
  const resolve = (files: Files, value: string, base?: string) => {
    const root = files.root.replaceAll("\\", "/").replace(/\/+$/, "")

    if (/^skill:\/\//i.test(value) || /^[a-z]:\//i.test(value) || value.startsWith("/")) return files.resolve(value)

    const relative = resolveArtifactPath(base ?? "", value)

    if (relative !== undefined) return files.resolve(relative)

    // Climbing past the workspace root: resolve from the referencing folder's absolute location.
    const dir = base ? `${root}/${base.replace(/\/+$/, "")}` : root

    return files.resolve(resolveArtifactPath(dir, value) ?? value)
  }

  // Screens survive tab switches, unlike Markdown and MountedSession objects. Weak client keys also drop results
  // from an old server connection without retaining its controller.
  const linkChecks = new WeakMap<SessionScreen, WeakMap<ServerRef["client"], LinkChecks>>()

  // Messages style a path as a link only when this says the file exists. Markdown renders call it, so the cache is no
  // Solid state.
  const linkExists = (link: Link): boolean | Promise<boolean> => {
    const session = sessions.current()
    const screen = ctx.screen.current()
    const files = screen?.file

    if (ctx.signal.aborted || !session || !screen || !files || (link.session && link.session.key !== session.key))
      return false

    const clients = linkChecks.get(screen) ?? new WeakMap<ServerRef["client"], LinkChecks>()
    linkChecks.set(screen, clients)
    const client = session.server.client
    const checks = clients.get(client) ?? { state: createLinkExistsState(), inFlight: new Map<number, LinkCheck>() }
    clients.set(client, checks)
    const root = files.root
    const cacheKey = JSON.stringify([session.key, root, link.base ?? null, link.href])

    const current = () =>
      !ctx.signal.aborted &&
      sessions.current()?.key === session.key &&
      files.root === root &&
      session.server.client === client

    const dispatch = (event: LinkExistsEvent) => {
      const next = transitionLinkExists(checks.state, event)
      checks.state = next.state

      next.effects.forEach((effect) => {
        if (effect.type === "abort-check") {
          const check = checks.inFlight.get(effect.attempt)
          checks.inFlight.delete(effect.attempt)
          clearTimeout(check?.timer)
          check?.controller.abort()
          check?.settle(false)

          return
        }

        const attempt = effect.attempt
        const controller = new AbortController()
        const signal = AbortSignal.any([ctx.signal, controller.signal])
        const drop = () => dispatch({ type: "check.dropped", key: effect.key, attempt })
        const answer: Pick<LinkCheck, "settle"> = { settle: () => undefined }

        const result = new Promise<boolean>((resolve) => {
          answer.settle = resolve
        })

        checks.inFlight.set(attempt, {
          controller,
          timer: setTimeout(drop, effect.timeoutMs),
          result,
          settle: answer.settle,
        })
        // A reload ends the check; the listener goes with the check's controller.
        ctx.signal.addEventListener("abort", drop, { once: true, signal: controller.signal })

        void import("./resolve-link")
          .then(async ({ checkFileLinkExists, parseFileLink }) => {
            if (!current()) return false

            // A link in a previewed document opens relative to it, so only that path counts.
            const path = parseFileLink(link.href).path

            const direct =
              link.base === undefined || path.startsWith("//") || path.startsWith("~")
                ? undefined
                : resolve(files, path, link.base)

            if (link.base === undefined) return checkFileLinkExists({ files, href: link.href, signal })

            return direct ? files.exists(direct) : false
          })
          .then((exists) => {
            // Aborted, failed or no-longer-current checks are retryable, not cached negatives.
            if (!current()) return drop()

            checks.inFlight.get(attempt)?.settle(exists)
            dispatch({ type: "check.settled", key: effect.key, attempt, exists, now: Date.now() })
          }, drop)
      })
    }

    dispatch({ type: "check.requested", key: cacheKey, now: Date.now() })

    const answer = linkExistsAnswer(checks.state, cacheKey)

    return answer.kind === "value" ? answer.value : (checks.inFlight.get(answer.attempt)?.result ?? false)
  }

  // Where the user is now, compared with where a link was clicked before its result counts.
  const linkRoute = (screen: SessionScreen): LinkRoute => ({
    sessionKey: sessions.current()?.key,
    root: screen.file.root,
    sameScreen: ctx.screen.current() === screen,
  })

  const dispatchLink = (event: LinkOpenEvent) => {
    const previous = untrack(() => unwrap(machines.linkOpen))
    const next = transitionLinkOpen(previous, event)

    if (next.state !== previous) setMachines(produce((draft) => void (draft.linkOpen = next.state)))

    next.effects.forEach(runLink)
  }

  const runLink = (effect: LinkOpenEffect) => {
    if (effect.type === "resolve") {
      const screen = ctx.screen.current()
      const attempt = effect.attempt

      if (!screen) return dispatchLink({ type: "link.cancelled", attempt })

      const controller = new AbortController()

      linkAttempts.set(attempt, {
        controller,
        screen,
        timer: setTimeout(() => dispatchLink({ type: "link.timed-out", attempt }), effect.timeoutMs),
      })

      void resolveLink(screen, effect, AbortSignal.any([ctx.signal, controller.signal])).then(
        (resolution) => dispatchLink({ type: "link.resolved", attempt, route: linkRoute(screen), resolution }),
        (cause) =>
          dispatchLink({
            type: "link.failed",
            attempt,
            route: linkRoute(screen),
            error: cause instanceof Error ? cause.message : String(cause),
          }),
      )

      return
    }

    if (effect.type === "sync") {
      const handle = linkAttempts.get(effect.attempt)

      if (!handle) return

      const files = handle.screen.file
      const attempt = effect.attempt

      // Confirm the file exists before a tab appears for it, and always reread: a cached copy can be stale. Silent,
      // because this click reports its own outcome, and a superseded click none.
      void files.sync(effect.path, { force: true, silent: true }).then(
        () => {
          const state = files.get(effect.path)
          const routed = sessions.current()

          dispatchLink({
            type: "file.synced",
            attempt,
            route: linkRoute(handle.screen),
            loaded: Boolean(state?.loaded),
            notFound: Boolean(state?.notFound),
            opened: !!routed && layout.stored(routed).includes(fileTabId(files, effect.path)),
            error: state?.error,
          })
        },
        (cause) =>
          dispatchLink({
            type: "link.failed",
            attempt,
            route: linkRoute(handle.screen),
            error: cause instanceof Error ? cause.message : String(cause),
          }),
      )

      return
    }

    if (effect.type === "abort") {
      const handle = linkAttempts.get(effect.attempt)
      linkAttempts.delete(effect.attempt)
      clearTimeout(handle?.timer)
      handle?.controller.abort()

      return
    }

    if (effect.type === "toast-failed") {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("load.failed"),
        description: effect.error ?? ctx.t("tab.notFound", { name: getFilename(effect.path) || effect.path }),
      })

      return
    }

    if (effect.type === "toast-timeout") {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("load.failed"),
        description: ctx.t("load.timeout", { name: getFilename(effect.path) || effect.path }),
      })

      return
    }

    const routed = sessions.current()
    const screen = ctx.screen.current()

    if (!routed || !screen) return

    if (effect.type === "open-exact") return open(routed, effect.path, { background: effect.background })

    if (effect.type === "open-picker") return openPicker(routed, effect.query, { background: effect.background })

    if (effect.type === "open-browser") {
      const pane = shared.browser()

      if (pane.status === "active") pane.value.open(routed, effect.url)

      return
    }

    batch(() => {
      applySelection(routed, screen.file, effect.path, effect.selection)
      layout.open(key(screen.file, effect.path), routed, { background: effect.background })

      // A tapped link switches the narrow-screen view; the side region still opens for when the window is wide.
      if (layout.narrow() && !layout.side.opened(routed)) layout.side.toggle(routed)
    })
    // After the batch, as in `open`: the mobile tab strip registers the tab before it leaves the browser.
    dispatchPicker({ type: "file.opened", sessionKey: routed.key })
  }

  const resolveLink = async (
    screen: SessionScreen,
    link: { href: string; base?: string; background: boolean },
    signal: AbortSignal,
  ): Promise<LinkResolution> => {
    const { findFileLink, isAbsoluteLink, parseFileLink } = await import("./resolve-link")
    const parsed = parseFileLink(link.href)
    const direct = resolve(screen.file, parsed.path, link.base)

    if (!direct) return { kind: "missing" }

    // Absolute paths, links written relative to a document, and agent previews name one exact file.
    if (isAbsoluteLink(parsed.path) || link.base !== undefined || link.background)
      return fileOrPage(screen, direct, parsed.selection)

    const target = await findFileLink({ files: screen.file, path: parsed.path, signal })

    if (target?.kind === "picker") return { kind: "picker", query: target.query }

    // With no match, the literal path still covers files the search index skips, such as an ignored `.env`.
    return fileOrPage(screen, target?.path ?? direct, parsed.selection)
  }

  // The browser pane shows HTML it can load. While it is pending or off, the file opens as a tab instead.
  const fileOrPage = (screen: SessionScreen, path: string, selection: LineRange | undefined): LinkResolution => {
    const pane = shared.browser()
    const routed = sessions.current()

    if (routed && artifactKind(path) === "html" && pane.status === "active" && pane.value.canOpen(routed, path))
      return { kind: "browser", url: workspaceFileUrl(screen.file.root, path) }

    return { kind: "file", path, selection }
  }

  onCleanup(() => {
    dispatchLink({ type: "disposed" })
    dispatchPicker({ type: "disposed" })
    dispatchOpenInApp({ type: "disposed" })
  })

  // Opens files the agent references as side panel tabs, inside or outside the workspace, or as
  // a browser tab for HTML when the desktop can load the file directly.
  ctx.add(LinkHandler, {
    match: () => true,
    exists: linkExists,
    open(link) {
      const session = sessions.current()
      const screen = ctx.screen.current()
      const files = screen?.file

      if (!session || !screen || !files || (link.session && link.session.key !== session.key)) return

      // A known workspace file (the palette, a file comment) opens at once with every file listed.
      if (link.exact || link.origin === "file")
        return dispatchLink({
          type: "link.exact",
          href: link.href,
          path: files.resolve(link.href),
          background: Boolean(link.background),
        })

      dispatchLink({
        type: "link.clicked",
        sessionKey: session.key,
        root: files.root,
        href: link.href,
        base: link.base,
        background: Boolean(link.background),
      })
    },
  })

  // A new workspace directory drops loaded files; reload the selected file tab.
  const root = createMemo<string | undefined>((previous) => ctx.screen.current()?.file.root ?? previous)

  const moved = createMemo(on(root, () => ({}), { defer: true }))

  createKeyed(moved, () => {
    const session = sessions.current()
    const screen = ctx.screen.current()

    if (!session || !screen) return

    const id = focused.get(screen)

    if (id && active(session, id)) void screen.file.sync(fileTabPath(screen.file, id), { force: true, silent: true })
  })

  // A session whose workspace is known and that has never shown a file opens its folder once, the way opening a folder
  // in an IDE does. The decision is made once per screen, so closing a panel the user opened later leaves it closed.
  const revealed = new WeakSet<SessionScreen>()

  const ready = createMemo(
    () => {
      const session = sessions.current()
      const screen = ctx.screen.current()

      if (!session || !screen || !layout.ready() || !screen.file.ready()) return

      return { session, screen, root: screen.file.root }
    },
    undefined,
    { equals: (previous, next) => previous?.session.key === next?.session.key && previous?.root === next?.root },
  )

  createKeyed(ready, (visit) => {
    if (revealed.has(visit.screen)) return
    revealed.add(visit.screen)

    if (layout.narrow() || layout.side.opened(visit.session) || layout.side.occupied(visit.session)) return

    // Background, so the composer keeps the keyboard focus the session opened with.
    openPicker(visit.session, "", { background: true })
  })
}

export default setup
