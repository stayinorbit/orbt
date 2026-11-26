import { createEffect, createSignal, createUniqueId, on, onCleanup, type JSX } from "solid-js"
import { createEventListener } from "@solid-primitives/event-listener"
import { useCommand, type CommandOption } from "@/shell/commands/command"
import { adjacentTabKey } from "@/shell/titlebar/tab-order"
import { useDialog } from "@opencode/ui/context/dialog"
import { previewSelectedLines } from "@opencode/session-ui/pierre/selection-bridge"
import { useFile, selectionFromLines, type FileSelection } from "@/workspaces/files/model"
import { useLanguage } from "@/runtime/i18n/language"
import { useComposerState } from "@/composer/persistence"
import { useServerSDK } from "@/runtime/server/client"
import { useData, useServer } from "@/runtime/server/current"
import { formatServerError } from "@/runtime/server/errors"
import { projectSettingsKey, useSettings } from "@/settings/model"
import { showToast } from "@/shell/notifications/toast"
import { fetchSessionExport } from "@/session/commands/export"
import { useSessionExporter } from "@/session/commands/export-session"
import { usePlatform } from "@/runtime/platform/platform"
import type { SessionModel } from "@/session/model"
import type { SessionRevert } from "@/session/revert"
import { usePluginClaims, usePluginScoped } from "@/runtime/plugin/commands"
import type { Region } from "@/runtime/plugin/panels"
import { sideTabShortcuts } from "@/runtime/plugin/closed-tabs"
import { useTabs } from "@/shell/tabs/tabs"
import { musicStore } from "@/music/model"
import {
  createCloseTabGuardState,
  createSessionCommandsState,
  selectCloseTabSwallowed,
  transitionCloseTabGuard,
  transitionSessionCommands,
  type CloseTabGuardEvent,
  type SessionCommandsEffect,
  type SessionCommandsEvent,
  type SessionDialogKind,
} from "@/session/commands/machine"

// Shared by every dispatch: pointer, focus and key events arrive constantly while the guard is disarmed.
const POINTER_DOWN: CloseTabGuardEvent = { type: "pointer.down" }

const FOCUS_IN: CloseTabGuardEvent = { type: "focus.in" }

const WINDOW_BLUR: CloseTabGuardEvent = { type: "window.blur" }

type SessionCommandSource = {
  identity: SessionModel["identity"]
  data: Pick<SessionModel["data"], "info">
  history: Pick<SessionModel["history"], "visibleUserMessages">
  layout: SessionModel["layout"]
}

export type SessionCommandContext = {
  session: SessionCommandSource
  region: Region
  background: {
    blocking: () => boolean
    move: () => Promise<void>
  }
  navigateMessageByOffset: (offset: number) => void
  jumpToMessage: (id: string) => void
  revert: Pick<SessionRevert, "undo" | "redo" | "canUndo" | "canRedo">
  focusInput: () => void
  // The composer's model, which a compaction runs with.
  model: () => { id: string; providerID: string; variant?: string } | undefined
}

const withCategory = (category: string) => {
  return (option: Omit<CommandOption, "category">): CommandOption => ({
    ...option,
    category,
  })
}

// Loads a dialog's chunk and returns its renderer.
async function loadDialog(kind: SessionDialogKind, context: SessionCommandContext): Promise<() => JSX.Element> {
  if (kind === "jump") {
    const { DialogJumpToMessage } = await import("./dialog-jump-to-message")

    return () => <DialogJumpToMessage session={context.session} onJump={context.jumpToMessage} />
  }

  if (kind === "fork") {
    const { DialogFork } = await import("@/session/commands/fork-dialog")

    return () => <DialogFork />
  }

  if (kind === "palette") {
    const { DialogCommandPalette } = await import("@/shell/commands/dialog")

    return () => <DialogCommandPalette />
  }

  if (kind === "rest") {
    const { RestOverlay } = await import("./rest-overlay")

    return () => <RestOverlay />
  }

  const { DialogSelectMcp } = await import("@/providers/connect/mcp-dialog")

  return () => <DialogSelectMcp />
}

export const useSessionCommands = (actions: SessionCommandContext) => {
  const command = useCommand()
  const dialog = useDialog()
  const file = useFile()
  const language = useLanguage()
  const prompt = useComposerState()
  const serverSDK = useServerSDK()
  const server = useServer()
  const data = useData()
  const settings = useSettings()
  const platform = usePlatform()
  const exporter = useSessionExporter()
  const pluginScoped = usePluginScoped()
  const pluginClaims = usePluginClaims()
  const tabs = useTabs()

  // The file the selected side tab shows; other tabs have no line selection.
  const activeFile = () => actions.region.selected()?.tab.file

  // Pinned tabs stay open, and hidden side-panel tabs do not claim Close Tab while the region is collapsed.
  const closableTab = () => {
    if (!actions.session.layout.view().side.opened()) return

    const entry = actions.region.selected()

    return entry && !entry.tab.pinned ? entry.key : undefined
  }

  const inSide = actions.region.focus
  // ⌘T inside the side region opens one of its tabs, unless the focused panel binds the key itself there.
  const sideKey = (event: KeyboardEvent) => inSide(event) && !pluginClaims(event)

  // As in a browser, ⌘⇧T reopens whichever tab closed last, side or session.
  const reopensSideTab = () => {
    const side = actions.region.lastClosedTime()

    if (side === undefined) return false
    const session = tabs.lastClosedTime()

    return session === undefined || side >= session
  }

  // ⌘W on the side panel's last tab, or on a panel with nothing left to close, closes the panel and moves focus out of
  // it, where one press too many would close the session tab; the guard swallows that press.
  const [closeGuard, setCloseGuard] = createSignal(createCloseTabGuardState())
  let settleFrame: number | undefined
  let quietTimer: ReturnType<typeof setTimeout> | undefined

  const dispatchCloseGuard = (event: CloseTabGuardEvent) => {
    const next = transitionCloseTabGuard(closeGuard(), event)

    if (next.state !== closeGuard()) setCloseGuard(next.state)
    next.effects.forEach((effect) => {
      if (effect.type === "quiet.schedule" || effect.type === "quiet.cancel") {
        clearTimeout(quietTimer)
        quietTimer = undefined

        if (effect.type === "quiet.cancel") return
        const attempt = effect.attempt
        quietTimer = setTimeout(() => {
          quietTimer = undefined
          dispatchCloseGuard({ type: "quiet.elapsed", attempt })
        }, effect.timeoutMs)

        return
      }

      if (settleFrame !== undefined) cancelAnimationFrame(settleFrame)
      settleFrame = undefined

      if (effect.type === "settle.cancel") return
      const attempt = effect.attempt
      settleFrame = requestAnimationFrame(() => {
        settleFrame = undefined
        dispatchCloseGuard({ type: "settle.completed", attempt })
      })
    })
  }

  createEventListener(document, "pointerdown", () => dispatchCloseGuard(POINTER_DOWN), { capture: true })
  createEventListener(document, "focusin", () => dispatchCloseGuard(FOCUS_IN), { capture: true })
  createEventListener(window, "blur", () => dispatchCloseGuard(WINDOW_BLUR))
  createEventListener(
    document,
    "keydown",
    (event) =>
      dispatchCloseGuard({ type: "key.down", key: event.key, matchesClose: command.matches("file.close", event) }),
    { capture: true },
  )
  createEffect(
    on(
      () => [actions.session.layout.tabKey(), actions.session.layout.view().side.opened()] as const,
      ([tabKey, sideOpened]) => dispatchCloseGuard({ type: "layout.synced", tabKey, sideOpened }),
      { defer: true },
    ),
  )
  onCleanup(() => dispatchCloseGuard({ type: "disposed" }))
  const cycleSideTabs = () => actions.session.layout.view().side.opened() && actions.region.keys().length > 1

  const sideFocused = (target: EventTarget | null) => {
    const element =
      target instanceof Element && target !== document.body && target !== document.documentElement
        ? target
        : document.activeElement

    return element instanceof Element && !!element.closest("#review-panel") && !pluginScoped(element)
  }

  const selectionPreview = (path: string, selection: FileSelection) => {
    const content = file.get(path)?.content?.content

    if (!content) return undefined

    return previewSelectedLines(content, { start: selection.startLine, end: selection.endLine })
  }

  const addSelectionToContext = (path: string, selection: FileSelection) => {
    const preview = selectionPreview(path, selection)
    prompt.context.add({ type: "file", path, selection, preview })
  }

  const canAddSelectionContext = () => {
    const path = activeFile()

    if (!path) return false

    return file.selectedLines(path) != null
  }

  const navigateMessageByOffset = actions.navigateMessageByOffset
  const focusInput = actions.focusInput

  const sessionCommand = withCategory(language.t("command.category.session"))
  const projectCommand = withCategory(language.t("command.category.project"))
  const fileCommand = withCategory(language.t("command.category.file"))
  const contextCommand = withCategory(language.t("command.category.context"))
  const viewCommand = withCategory(language.t("command.category.view"))
  const mcpCommand = withCategory(language.t("command.category.mcp"))
  const permissionsCommand = withCategory(language.t("command.category.permissions"))

  const [commandsState, setCommandsState] = createSignal(createSessionCommandsState())
  const jumpDialog = createUniqueId()
  const restDialog = createUniqueId()
  const dialogIds: Partial<Record<SessionDialogKind, string>> = { jump: jumpDialog, rest: restDialog }
  const dialogOnClose: Partial<Record<SessionDialogKind, () => void>> = {}
  let restOpen = false
  let restEditorWasOpen = false

  const restoreRestLayout = () => {
    if (!restOpen) return

    restOpen = false
    actions.session.layout.view().editor.setOpened(restEditorWasOpen)
  }

  onCleanup(() => {
    restoreRestLayout()
    dialog.close(jumpDialog)
    dialog.close(restDialog)
  })
  // Renders each dialog once its chunk has loaded.
  const dialogs: Partial<Record<SessionDialogKind, () => JSX.Element>> = {}
  let dialogTimer: ReturnType<typeof setTimeout> | undefined

  const dispatchCommands = (event: SessionCommandsEvent) => {
    const next = transitionSessionCommands(commandsState(), event)

    if (next.state !== commandsState()) setCommandsState(next.state)
    next.effects.forEach((effect) =>
      Promise.try(() => runCommandEffect(effect)).catch((cause: unknown) => console.error("[session.commands]", cause)),
    )
  }

  const runCommandEffect = (effect: SessionCommandsEffect) => {
    if (effect.type === "compact.run") {
      data.session.compact({ sessionID: effect.sessionID, model: actions.model() }).then(
        () => dispatchCommands({ type: "compact.succeeded", attempt: effect.attempt, sessionID: effect.sessionID }),
        (cause: unknown) =>
          dispatchCommands({ type: "compact.failed", attempt: effect.attempt, sessionID: effect.sessionID, cause }),
      )

      return
    }

    if (effect.type === "dialog.load") {
      const attempt = effect.attempt
      const kind = effect.kind
      clearTimeout(dialogTimer)
      dialogTimer = setTimeout(() => dispatchCommands({ type: "dialog.timed-out", attempt }), effect.timeoutMs)
      loadDialog(kind, actions).then(
        (render) => {
          dialogs[kind] = render
          dispatchCommands({ type: "dialog.loaded", attempt })
        },
        (cause: unknown) => dispatchCommands({ type: "dialog.load-failed", attempt, cause }),
      )

      return
    }

    if (effect.type === "dialog.cancel") {
      clearTimeout(dialogTimer)
      dialogTimer = undefined

      return
    }

    if (effect.type === "dialog.show") {
      const render = dialogs[effect.kind]

      if (render) dialog.show(render, dialogOnClose[effect.kind], dialogIds[effect.kind])

      return
    }

    showToast({ title: formatServerError(effect.cause, language.t, language.t("common.requestFailed")) })
  }

  createEffect(
    on(
      () => actions.session.identity.sessionKey(),
      (sessionKey) => dispatchCommands({ type: "session.changed", sessionKey }),
      { defer: true },
    ),
  )
  onCleanup(() => dispatchCommands({ type: "disposed" }))

  const openDialog = (kind: SessionDialogKind) =>
    dispatchCommands({ type: "dialog.requested", kind, sessionKey: actions.session.identity.sessionKey() })

  const exportSession = () => {
    const sessionID = actions.session.identity.params.id

    if (sessionID) exporter.export({ server: server.key, sessionID })
  }

  const shareToHub = async () => {
    const sessionID = actions.session.identity.params.id

    if (!sessionID) return

    const title = actions.session.identity.params.title ?? "Shared session"
    // SAFETY: Vite env var is typed as any; coalesce to string | undefined.
    const hubBase = import.meta.env.VITE_HUB_URL || "https://hub.orbt.dev"
    const lines = [`# ${title}`, "", "Shared from an Orbt session.", ""]

    try {
      const data = await fetchSessionExport({ sessionID, api: serverSDK.api })

      for (const message of data.messages) {
        if (message.type !== "user" && message.type !== "assistant") continue

        // Users carry their prompt as text; assistants carry it as text parts among reasoning and tool calls.
        const text =
          message.type === "user"
            ? message.text
            : message.content
                .filter((part) => part.type === "text")
                .map((part) => part.text)
                .join("\n")

        if (text.trim()) lines.push(`## ${message.type === "user" ? "User" : "Assistant"}`, "", text.trim(), "")
      }
    } catch {
      // A failed export still shares a usable body of just the header and the session ID.
    }

    const body =
      lines.length > 4 ? lines.join("\n") : `Shared from an Orbt session.\n\nSession ID: \`${sessionID}\`\n`

    // Try sharing directly to the Hub API
    try {
      const res = await fetch(`${hubBase}/api/sessions/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionID, title, markdown: body }),
      })

      if (res.ok) {
        // SAFETY: the Hub share response is JSON with optional absolute and relative URLs for the shared session.
        const json = (await res.json()) as { fullUrl?: string; url?: string }
        const shareLink = json.fullUrl || `${hubBase}${json.url}`
        await (platform.writeClipboardText?.(shareLink) ?? navigator.clipboard?.writeText(shareLink)).catch(() => {})
        showToast({
          variant: "success",
          icon: "circle-check",
          title: "Session Shared to Hub",
          description: "Public link copied to clipboard",
        })
        platform.openExternal(shareLink)

        return
      }
    } catch {
      // Fall through to browser draft
    }

    const url = `${hubBase}/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
    platform.openExternal(url)
  }

  const copySessionID = async () => {
    const sessionID = actions.session.identity.params.id

    if (!sessionID) return

    try {
      await (platform.writeClipboardText?.(sessionID) ?? navigator.clipboard.writeText(sessionID))
      showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("common.copied"),
        description: sessionID,
      })
    } catch (err) {
      showToast({
        variant: "error",
        title: language.t("toast.session.copyID.failed.title"),
        description: err instanceof Error ? err.message : language.t("toast.session.copyID.failed.description"),
      })
    }
  }

  const copyProjectID = async () => {
    const projectID = actions.session.data.info()?.projectID

    if (!projectID) return

    try {
      await (platform.writeClipboardText?.(projectID) ?? navigator.clipboard.writeText(projectID))
      showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("common.copied"),
        description: projectID,
      })
    } catch (err) {
      showToast({
        variant: "error",
        title: language.t("toast.project.copyID.failed.title"),
        description: err instanceof Error ? err.message : language.t("toast.project.copyID.failed.description"),
      })
    }
  }

  const openFile = () => openDialog("palette")

  // In the pane holding focus; the region itself, or a key a native page handed over, means the selected tab's pane.
  const focusedPane = () => {
    const pane = document.activeElement?.closest("[data-pane-content]")?.getAttribute("data-pane-content")

    return pane === "side" || pane === "split" ? pane : undefined
  }

  // With nothing left to close, ⌘W closes the side panel itself, as an editor closes the focused pane before the window.
  const closeTab = async () => {
    if (actions.region.closeNewTab(focusedPane())) {
      const panel = document.getElementById("review-panel")

      // A launcher row that held focus is gone; focus stays in the panel so closing it next returns focus. Closing the
      // strip's last New tab closes the panel too, which already gave focus back.
      if (panel && actions.session.layout.view().side.opened() && !panel.contains(document.activeElement))
        panel.focus({ preventScroll: true, focusVisible: false })

      return true
    }

    const tab = closableTab()

    if (tab) return actions.region.close(tab)
    actions.region.toggle()

    return true
  }

  const openSideTab = () => actions.region.openNewTab(focusedPane())

  const selectAdjacentSideTab = (offset: -1 | 1) => {
    const key = adjacentTabKey(actions.region.keys(), actions.region.active(), offset)

    if (key) selectSideTab(key)
  }

  const selectSideTab = (key: string) => {
    actions.region.select(key)

    const panel = document.getElementById("review-panel")

    if (!panel) return

    const active = document.activeElement

    if (
      active instanceof HTMLElement &&
      panel.contains(active) &&
      !active.closest('[role="tab"][aria-selected="false"], [inert], .hidden')
    )
      return
    ;(panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? panel).focus({ preventScroll: true })
  }

  const addSelection = () => {
    const path = activeFile()

    if (!path) return

    const range = file.selectedLines(path)

    if (!range) {
      showToast({
        title: language.t("toast.context.noLineSelection.title"),
        description: language.t("toast.context.noLineSelection.description"),
      })

      return
    }

    addSelectionToContext(path, selectionFromLines(range))
  }

  const chooseMcp = () => openDialog("mcp")

  const sessionProject = () => projectSettingsKey(serverSDK.scope, actions.session.data.info()?.projectID)

  const autoAccepting = () => settings.permissions.autoApproves(sessionProject())

  // From a session the toggle sets this project's choice, falling back to the default when they match.
  const toggleAutoAccept = () => {
    const project = sessionProject()
    const active = !autoAccepting()

    if (!project) settings.permissions.setAutoApproveDefault(active)
    else
      settings.permissions.setAutoApproveOverride(
        project,
        active === settings.permissions.autoApproveDefault() ? undefined : active,
      )

    if (!active) {
      showToast({
        title: language.t("toast.permissions.autoaccept.off.title"),
        description: language.t("toast.permissions.autoaccept.off.description"),
      })

      return
    }

    showToast({
      title: project
        ? language.t("toast.permissions.autoaccept.project.title")
        : language.t("toast.permissions.autoaccept.on.title"),
      description: project
        ? language.t("toast.permissions.autoaccept.project.description")
        : language.t("toast.permissions.autoaccept.on.description"),
    })
  }

  const undo = actions.revert.undo
  const redo = actions.revert.redo

  const compact = () => {
    const sessionID = actions.session.identity.params.id

    if (sessionID) dispatchCommands({ type: "compact.requested", sessionID })
  }

  const fork = () => {
    if (actions.session.identity.params.id) openDialog("fork")
  }

  const sessionCmds = () => [
    sessionCommand({
      id: "session.new",
      title: language.t("command.session.new"),
      slash: "new",
      onSelect: (source) => command.trigger("tab.new", source),
    }),
    sessionCommand({
      id: "session.undo",
      title: language.t("command.session.undo"),
      description: language.t("command.session.undo.description"),
      slash: "undo",
      disabled: !actions.revert.canUndo(),
      onSelect: undo,
    }),
    sessionCommand({
      id: "session.redo",
      title: language.t("command.session.redo"),
      description: language.t("command.session.redo.description"),
      slash: "redo",
      disabled: !actions.revert.canRedo(),
      onSelect: redo,
    }),
    sessionCommand({
      id: "session.compact",
      title: language.t("command.session.compact"),
      description: language.t("command.session.compact.description"),
      slash: "compact",
      disabled: !actions.session.identity.params.id || actions.session.history.visibleUserMessages().length === 0,
      onSelect: compact,
    }),
    sessionCommand({
      id: "session.background",
      title: language.t("command.session.background"),
      keybind: "ctrl+b",
      disabled: !actions.background.blocking(),
      onSelect: actions.background.move,
    }),
    sessionCommand({
      id: "session.fork",
      title: language.t("command.session.fork"),
      description: language.t("command.session.fork.description"),
      slash: "fork",
      disabled: !actions.session.identity.params.id || actions.session.history.visibleUserMessages().length === 0,
      onSelect: fork,
    }),
    sessionCommand({
      id: "session.export",
      title: language.t("command.session.export"),
      description: language.t("command.session.export.description"),
      slash: "export",
      disabled:
        !actions.session.identity.params.id ||
        exporter.exporting({ server: server.key, sessionID: actions.session.identity.params.id }),
      onSelect: exportSession,
    }),
    sessionCommand({
      id: "session.shareToHub",
      title: "Share to Orbt Hub",
      description: "Open a draft post on Orbt Hub pre-filled with this session.",
      slash: "share",
      disabled: !actions.session.identity.params.id,
      onSelect: shareToHub,
    }),
    sessionCommand({
      id: "session.copyID",
      title: language.t("command.session.copyID"),
      disabled: !actions.session.identity.params.id,
      onSelect: copySessionID,
    }),
  ]

  const fileCmds = () => {
    const tab = closableTab()
    const cycle = cycleSideTabs()
    const side = actions.session.layout.view().side.opened()

    return [
      fileCommand({
        id: "file.open",
        title: language.t("command.file.open"),
        description: language.t("palette.search.placeholder"),
        keybind: "mod+p",
        slash: "open",
        onSelect: openFile,
      }),
      fileCommand({
        id: "file.close",
        title: language.t("command.tab.close"),
        keybind: "mod+w",
        follows: "tab.close",
        hidden: !tab,
        // While the side region is open, ⌘W closes its tabs wherever focus is.
        when: (event) => (side ? !pluginClaims(event) : selectCloseTabSwallowed(closeGuard())),
        onSelect: async (source) => {
          if (!side) return

          const tabKey = actions.session.layout.tabKey()
          const sideOpened = actions.session.layout.view().side.opened()

          if (!(await closeTab())) return

          dispatchCloseGuard({
            type: "close.completed",
            keybind: source === "keybind",
            tabKey,
            sideOpened,
          })
        },
      }),
      side &&
        fileCommand({
          id: "file.tab.new",
          title: "",
          keybind: settings.keybinds.get("tab.new") ?? "mod+t",
          hidden: true,
          when: sideKey,
          onSelect: openSideTab,
        }),
      fileCommand({
        id: "file.tab.reopen",
        title: "",
        keybind: settings.keybinds.get("tab.reopenClosed") ?? "mod+shift+t",
        hidden: true,
        when: (event) => reopensSideTab() && !pluginClaims(event),
        onSelect: () => actions.region.reopen(),
      }),
      cycle &&
        fileCommand({
          id: "file.tab.prev",
          title: "",
          keybind: settings.keybinds.get("tab.prev") ?? "mod+option+ArrowLeft,ctrl+shift+tab",
          hidden: true,
          when: (event) => sideFocused(event.target),
          onSelect: () => selectAdjacentSideTab(-1),
        }),
      cycle &&
        fileCommand({
          id: "file.tab.next",
          title: "",
          keybind: settings.keybinds.get("tab.next") ?? "mod+option+ArrowRight,ctrl+tab",
          hidden: true,
          when: (event) => sideFocused(event.target),
          onSelect: () => selectAdjacentSideTab(1),
        }),
      ...(actions.session.layout.view().side.opened()
        ? sideTabShortcuts({
            keys: actions.region.keys,
            active: actions.region.active,
            select: selectSideTab,
            when: inSide,
          }).map(fileCommand)
        : []),
    ].filter((v) => !!v)
  }

  const projectCmds = () => [
    projectCommand({
      id: "project.copyID",
      title: language.t("command.project.copyID"),
      disabled: !actions.session.data.info()?.projectID,
      onSelect: copyProjectID,
    }),
  ]

  const contextCmds = () => [
    contextCommand({
      id: "context.addSelection",
      title: language.t("command.context.addSelection"),
      description: language.t("command.context.addSelection.description"),
      keybind: "mod+shift+l",
      disabled: !canAddSelectionContext(),
      onSelect: addSelection,
    }),
  ]

  const viewCmds = () => [
    viewCommand({
      id: "review.toggle",
      title: language.t("command.review.toggle"),
      keybind: "mod+shift+r",
      onSelect: actions.region.toggle,
    }),
    viewCommand({
      id: "editor.toggle",
      title: language.t("command.editor.toggle"),
      description: language.t("command.editor.toggle.description"),
      slash: "editor",
      keybind: "mod+shift+e",
      onSelect: () => {
        const view = actions.session.layout.view()
        const next = !view.editor.opened()
        view.editor.setOpened(next)

        if (next) {
          view.side.setOpened(true)
        }
      },
    }),
    viewCommand({
      id: "music.toggle",
      title: language.t("command.music.toggle"),
      description: language.t("command.music.toggle.description"),
      slash: "music",
      onSelect: () => {
        musicStore.setDockOpen(true)

        if (!musicStore.isPlaying()) {
          musicStore.togglePlay()
        }
      },
    }),
    viewCommand({
      id: "music.dock",
      title: language.t("command.music.dock"),
      description: language.t("command.music.dock.description"),
      slash: "player",
      onSelect: () => musicStore.toggleDock(),
    }),
    viewCommand({
      id: "music.lounge",
      title: language.t("command.music.lounge"),
      description: language.t("command.music.lounge.description"),
      slash: "lounge",
      onSelect: () => {
        musicStore.setTabOpened(true)
      },
    }),
    viewCommand({
      id: "music.waves",
      title: language.t("command.music.waves"),
      description: language.t("command.music.waves.description"),
      slash: "waves",
      onSelect: () => {
        musicStore.setWaveEnabled(!musicStore.waveEnabled())
      },
    }),
    viewCommand({
      id: "rest.open",
      title: language.t("command.rest.title"),
      description: language.t("command.rest.description"),
      slash: "rest",
      onSelect: () => {
        if (restOpen) return

        const view = actions.session.layout.view()
        restEditorWasOpen = view.editor.opened()
        restOpen = true
        view.editor.setOpened(true)
        view.side.setOpened(true)
        dialogOnClose.rest = restoreRestLayout
        openDialog("rest")
      },
    }),
    sessionCommand({
      id: "hub.open",
      title: language.t("command.hub.open"),
      description: language.t("command.hub.open.description"),
      slash: "hub",
      onSelect: () => {
        const hubBase = import.meta.env.VITE_HUB_URL || "https://hub.orbt.dev"
        platform.openExternal(hubBase)
      },
    }),
    ...(actions.region.pane("bottom").keys().length > 0
      ? [
          viewCommand({
            id: "bottom.toggle",
            title: language.t("command.bottom.toggle"),
            keybind: "mod+j",
            onSelect: () => {
              const bottom = actions.session.layout.view().bottom
              bottom.setOpened(!bottom.opened())
            },
          }),
        ]
      : []),
    viewCommand({
      id: "input.focus",
      title: language.t("command.input.focus"),
      keybind: "ctrl+l",
      onSelect: focusInput,
    }),
  ]

  const messageCmds = () => [
    sessionCommand({
      id: "session.jumpToMessage",
      title: language.t("dialog.jump.title"),
      description: language.t("command.session.jumpToMessage.description"),
      keybind: "mod+alt+g",
      disabled: !actions.session.identity.params.id,
      onSelect: () => openDialog("jump"),
    }),
    sessionCommand({
      id: "message.previous",
      title: language.t("command.message.previous"),
      description: language.t("command.message.previous.description"),
      keybind: "mod+alt+[",
      disabled: !actions.session.identity.params.id,
      onSelect: () => navigateMessageByOffset(-1),
    }),
    sessionCommand({
      id: "message.next",
      title: language.t("command.message.next"),
      description: language.t("command.message.next.description"),
      keybind: "mod+alt+]",
      disabled: !actions.session.identity.params.id,
      onSelect: () => navigateMessageByOffset(1),
    }),
  ]

  const mcpCmds = () => [
    mcpCommand({
      id: "mcp.toggle",
      title: language.t("command.mcp.toggle"),
      description: language.t("command.mcp.toggle.description"),
      keybind: "mod+;",
      slash: "mcp",
      onSelect: chooseMcp,
    }),
  ]

  const permissionsCmds = () => [
    permissionsCommand({
      id: "permissions.autoaccept",
      title: autoAccepting()
        ? language.t("command.permissions.autoaccept.disable")
        : sessionProject()
          ? language.t("command.permissions.autoaccept.project")
          : language.t("command.permissions.autoaccept.enable"),
      keybind: "mod+shift+a",
      disabled: false,
      onSelect: toggleAutoAccept,
    }),
  ]

  command.register("session", () => [
    ...sessionCmds(),
    ...projectCmds(),
    ...fileCmds(),
    ...contextCmds(),
    ...viewCmds(),
    ...messageCmds(),
    ...mcpCmds(),
    ...permissionsCmds(),
  ])
}
