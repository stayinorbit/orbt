import { createMemo, createSignal, For, Match, on, onCleanup, Show, Switch, untrack } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { Dynamic } from "solid-js/web"
import { isSupportedLanguage, type Lang, type ThemedToken } from "@pierre/highlights"
import { makeEventListener } from "@solid-primitives/event-listener"
import { createResizeObserver } from "@solid-primitives/resize-observer"
import type { FileSearchHandle } from "@opencode/session-ui/file"
import { FileSearchBar } from "@opencode/session-ui/file-search"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import { useFileComponent } from "@opencode/ui/context/file"
import { previewSelectedLines } from "@opencode/session-ui/pierre/selection-bridge"
import { createLineCommentControllerV2 } from "@opencode/session-ui/v2/line-comment-annotations-v2"
import { sampledChecksum } from "@opencode/util/encode"
import { LineCommentOverflowIcon } from "@opencode/ui/line-comment"
import { Menu } from "@opencode/ui/menu"
import { createKeyed, usePlugin, type LineRange, type MountedSession, type SessionScreen } from "@opencode/plugin/gui"
import { artifactKind } from "@opencode/util/artifact"

import ArtifactView from "./artifact-view"
import {
  buildLayoutFromLines,
  editFromDisplay,
  foldableBlocksInLines,
  hiddenLines,
  type FoldLayout,
  type FoldLine,
} from "./editor-fold"
import {
  duplicateLines,
  indentGuideColumns,
  indentLines,
  matchingBracket,
  moveLines,
  nextOccurrence,
  smartHome,
  toggleLineComments,
  type TextCommand,
} from "./editor-commands"
import { createEditorDocument, updateEditorDocument, type EditorDocument } from "./editor-lines"
import { editBaseline, editorText } from "./editor-draft"
import { contentDiff, reviewHunk, type ContentDiff, type DiffHunk } from "./editor-diff"
import { removeChange, setActivity, upsertChange, type ChangeStore } from "./agent-changes"
import { EditorHighlighter } from "./editor-highlight"
import { sameFilePath } from "./path-match"
import { useShared } from "./context"
import { createPreviewFind, PreviewFindBar } from "./find"
import {
  createGhostTextState,
  ghostTextOffset,
  ghostTextSuggestion,
  transitionGhostText,
  type GhostTextEffect,
  type GhostTextEvent,
  type GhostTextState,
} from "./ghost-text-machine"
import { ghostPrompt, ghostRequest, sanitizeGhost, type GhostSegment } from "./ghost-text"
import {
  EDITOR_FONT_SIZE,
  EDITOR_MAX_FONT_SIZE,
  EDITOR_MIN_FONT_SIZE,
} from "./preferences"
import {
  createIntentCodingState,
  intentCodingBlocks,
  intentCodingSuggestion,
  intentCodingOffset,
  transitionIntentCoding,
  type IntentCodingEvent,
  type IntentCodingState,
} from "./intent-coding-machine"
import { chatPrompt, intentPrompt, intentRequest, sanitizeIntent } from "./intent-coding"
import { codingActivityFromEvent, type CodingOperation } from "./coding-activity"
import type FileDefinition from "./index"
import { fileTabPath } from "./path"
import {
  FILE_SCROLL_INTERACTED,
  FILE_SCROLL_RESTORE_REQUESTED,
  FILE_SCROLL_REVEAL_REQUESTED,
  canRestoreFileScroll,
  canSaveFileScroll,
  createFileScrollState,
  sameFileScrollContext,
  transitionFileScroll,
  type FileScrollContext,
  type FileScrollEffect,
  type FileScrollEvent,
  type FileScrollPos,
} from "./scroll-machine"

type FileSelection = { startLine: number; endLine: number; startChar: number; endChar: number }

function selectionFromLines(range: LineRange): FileSelection {
  const startLine = Math.min(range.start, range.end)
  const endLine = Math.max(range.start, range.end)

  return {
    startLine,
    endLine,
    startChar: 0,
    endChar: 0,
  }
}

const selectionSide = (range: LineRange) => range.endSide ?? range.side ?? "additions"

function tokenStyle(token: ThemedToken) {
  const flags = token.fontStyle ?? 0

  return [token.color && `color:${token.color}`, flags & 1 && "font-style:italic", flags & 2 && "font-weight:bold"]
    .filter(Boolean)
    .join(";")
}

const EDITOR_PADDING_TOP = 8

function clampFontSize(size: number) {
  return Math.min(EDITOR_MAX_FONT_SIZE, Math.max(EDITOR_MIN_FONT_SIZE, Math.round(size)))
}

function lineHeightFor(fontSize: number) {
  return Math.round(fontSize * 1.5)
}

/** The visible line containing an offset in the folded display text. */
function displayLineAt(layout: FoldLayout, offset: number): FoldLine | undefined {
  const lines = layout.lines
  let low = 0
  let high = lines.length - 1
  let found: FoldLine | undefined

  while (low <= high) {
    const middle = (low + high) >> 1
    const line = lines[middle]

    if (offset >= line.displayStart) {
      found = line
      low = middle + 1
    } else high = middle - 1
  }

  return found ?? lines[0]
}

function insertGhostAt(segments: readonly GhostSegment[], at: number, ghost: string): GhostSegment[] {
  const out: GhostSegment[] = []
  let offset = 0
  let inserted = false

  for (const segment of segments) {
    const end = offset + segment.text.length

    if (!inserted && at <= end) {
      const local = Math.max(0, at - offset)

      if (local > 0) out.push({ text: segment.text.slice(0, local), style: segment.style })
      out.push({ text: ghost, ghost: true })

      if (local < segment.text.length) out.push({ text: segment.text.slice(local), style: segment.style })
      inserted = true
    } else out.push(segment)

    offset = end
  }

  if (!inserted) out.push({ text: ghost, ghost: true })

  return out
}

type RenderSegment = GhostSegment & { readonly match?: boolean }

function markBracketMatches(
  segments: readonly GhostSegment[],
  positions: readonly number[],
): readonly RenderSegment[] {
  if (positions.length === 0) return segments

  const marked = new Set(positions)
  const out: RenderSegment[] = []
  let offset = 0

  for (const segment of segments) {
    let start = 0

    for (let index = 0; index < segment.text.length; index++) {
      if (!marked.has(offset + index)) continue

      if (index > start) out.push({ ...segment, text: segment.text.slice(start, index) })
      out.push({ ...segment, text: segment.text[index], match: true })
      start = index + 1
    }

    if (start === 0) out.push(segment)
    else if (start < segment.text.length) out.push({ ...segment, text: segment.text.slice(start) })

    offset += segment.text.length
  }

  return out
}

function findMatches(text: string, query: string) {
  if (!query) return []
  const needle = query.toLowerCase()
  const haystack = text.toLowerCase()
  const matches: number[] = []

  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + needle.length)) matches.push(at)

  return matches
}

function FileCommentMenu(props: {
  moreLabel: string
  editLabel: string
  deleteLabel: string
  onEdit: VoidFunction
  onDelete: VoidFunction
}) {
  return (
    <div onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
      <Menu gutter={4}>
        <Menu.Trigger as="button" type="button" data-slot="line-comment-v2-overflow" aria-label={props.moreLabel}>
          <LineCommentOverflowIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content>
            <Menu.Item onSelect={props.onEdit}>{props.editLabel}</Menu.Item>
            <Menu.Item onSelect={props.onDelete}>{props.deleteLabel}</Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu>
    </div>
  )
}

/** The code view's scroll element and the animation frame that restores or stores its scroll. */
type ScrollTarget = { element?: HTMLDivElement; frame?: number }

type FindState = { find: FileSearchHandle | null; root?: HTMLDivElement }

/** The session the view shows and the one it showed before a switch, whose unsaved scroll a switch still stores. */
type ShownSessions = { current: MountedSession; previous?: MountedSession }

function createScrollSync(input: {
  context: () => Omit<FileScrollContext, "scroller">
  get: () => FileScrollPos | undefined
  write: (sessionKey: string, scrollKey: string, position: FileScrollPos) => void
}) {
  const scroller: ScrollTarget = {}
  const [hasScroller, setHasScroller] = createSignal(false)
  const [code, setCode] = createSignal<HTMLElement[]>([])
  const [scrollState, setScrollState] = createSignal(createFileScrollState())

  const dispatch = (event: FileScrollEvent) => {
    const next = transitionFileScroll(untrack(scrollState), event)

    setScrollState(next.state)
    next.effects.forEach(run)
  }

  const run = (effect: FileScrollEffect) => {
    if (effect.type === "save.write") return input.write(effect.sessionKey, effect.scrollKey, effect.position)

    if (scroller.frame !== undefined) cancelAnimationFrame(scroller.frame)
    scroller.frame = undefined

    if (effect.type === "frame.cancel") return
    const attempt = effect.attempt

    if (effect.type === "frame.save") {
      scroller.frame = requestAnimationFrame(() => {
        scroller.frame = undefined
        dispatch({ type: "save.stepped", attempt })
      })

      return
    }

    scroller.frame = requestAnimationFrame(() => {
      scroller.frame = undefined

      if (canRestoreFileScroll(untrack(scrollState), attempt)) restore()
      dispatch({ type: "restore.stepped", attempt })
    })
  }

  const interacted = () => dispatch(FILE_SCROLL_INTERACTED)

  const getCode = () => {
    const el = scroller.element

    if (!el) return []

    const host = el.querySelector("diffs-container")

    if (!(host instanceof HTMLElement)) return []

    const root = host.shadowRoot

    if (!root) return []

    return Array.from(root.querySelectorAll("[data-code]")).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node.clientWidth > 0,
    )
  }

  const onCodeScroll = (event: Event) => {
    const el = scroller.element

    if (!el || !canSaveFileScroll(untrack(scrollState))) return

    const target = event.currentTarget

    if (!(target instanceof HTMLElement)) return

    dispatch({ type: "scrolled", position: { x: target.scrollLeft, y: el.scrollTop } })
  }

  const sync = () => {
    const next = getCode()
    const current = code()

    if (next.length === current.length && next.every((el, i) => el === current[i])) return
    setCode(next)
  }

  const restore = () => {
    const el = scroller.element

    if (!el || el.clientHeight === 0 || el.clientWidth === 0) return

    const pos = input.get()

    if (!pos) return

    sync()

    if (code().length > 0) {
      for (const item of code()) {
        if (item.scrollLeft !== pos.x) item.scrollLeft = pos.x
      }
    }

    if (el.scrollTop !== pos.y) el.scrollTop = pos.y

    if (code().length > 0) return

    if (el.scrollLeft !== pos.x) el.scrollLeft = pos.x
  }

  // Scroll events a restore or a layout clamp fires arrive while restoring and are not the user's to store.
  const handleScroll = (event: Event & { currentTarget: HTMLDivElement }) => {
    if (!canSaveFileScroll(untrack(scrollState))) return

    if (code().length === 0) sync()

    dispatch({
      type: "scrolled",
      position: { x: code()[0]?.scrollLeft ?? event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop },
    })
  }

  // The diff's code columns scroll on their own; listen to the ones on screen.
  createKeyed(code, (items) => items.forEach((item) => makeEventListener(item, "scroll", onCodeScroll)))

  createKeyed(
    () => ({ ...input.context(), scroller: hasScroller() }),
    (context) => dispatch({ type: "context.synced", context }),
    { equals: sameFileScrollContext },
  )

  // The ref runs before the file renders into the element; the machine restores a frame after the mount. The code view
  // unmounts while an artifact shows its preview, and restores again when its source shows.
  const setViewport = (el: HTMLDivElement) => {
    scroller.element = el
    // Input, not the scroll events a restore or a layout change fires, hands the view to the user.
    makeEventListener(el, "wheel", interacted, { passive: true, capture: true })
    makeEventListener(el, "mousewheel", interacted, { passive: true, capture: true })
    makeEventListener(el, "pointerdown", interacted, { passive: true, capture: true })
    makeEventListener(el, "touchstart", interacted, { passive: true, capture: true })
    makeEventListener(el, "keydown", interacted, { capture: true })
    setHasScroller(true)
    onCleanup(() => {
      if (scroller.element !== el) return
      scroller.element = undefined
      setCode([])
      setHasScroller(false)
    })
  }

  onCleanup(() => dispatch({ type: "disposed" }))

  return {
    handleScroll,
    interacted,
    requestRestore: () => dispatch(FILE_SCROLL_RESTORE_REQUESTED),
    reveal: () => dispatch(FILE_SCROLL_REVEAL_REQUESTED),
    setViewport,
  }
}

export function SessionFileView(props: { session: MountedSession; screen: SessionScreen; id: string }) {
  const ctx = usePlugin<typeof FileDefinition>()
  const layout = ctx.layout
  const shared = useShared()
  const fileComponent = useFileComponent()
  const file = props.screen.file
  const comment = props.screen.comment
  const composer = props.screen.composer
  // The stored side tab key doubles as the scroll key, as it did before plugins.
  const key = () => `file:${props.id}`
  const active = () => shared.active(props.session, props.id)

  const state: FindState = { find: null }

  const search = {
    register: (handle: FileSearchHandle | null) => {
      state.find = handle
    },
  }

  const path = createMemo(() => fileTabPath(file, props.id))

  const current = createMemo(() => {
    const p = path()

    if (!p) return

    return file.get(p)
  })

  const contents = createMemo(() => current()?.content?.content ?? "")
  const cacheKey = createMemo(() => sampledChecksum(contents()))

  // Text is edited in place. Only binary files need ArtifactView's preview.
  const canEdit = createMemo(() => !!props.session.server.local && current()?.content?.type === "text" && !!path())

  const artifact = createMemo(
    () => current()?.content?.type === "binary" || (!canEdit() && artifactKind(path() ?? "") !== "text"),
  )

  const draft = createMemo(() => {
    const target = path()

    return target ? shared.draft.get(props.session.key, target) : undefined
  })

  // A clean draft must never hide disk content: the agent may have rewritten the file.
  const editorValue = createMemo(() => editorText(draft(), contents()))

  const edit = (text: string) => {
    const target = path()

    if (!target || text === editorValue()) return

    shared.draft.set(props.session.key, target, text, editBaseline(draft(), contents()))
  }

  const saveEdit = () => {
    const target = path()

    if (target) {
      localWrittenText = editorValue()
      void shared.draft.save(props.session, props.screen, target)
    }
  }

  // Ghost text is one suggestion at the caret, drawn by the highlight layer above the textarea.
  let editorRef: HTMLTextAreaElement | undefined
  let ghostTimer: ReturnType<typeof setTimeout> | undefined
  let ghostController: AbortController | undefined
  let intentTimer: ReturnType<typeof setTimeout> | undefined

  const editorPreferences = () => ctx.stores.editor.value
  const fontSize = createMemo(() => clampFontSize(editorPreferences().fontSize ?? EDITOR_FONT_SIZE))
  const softWrap = createMemo(() => editorPreferences().wordWrap ?? true)
  const lineHeight = createMemo(() => lineHeightFor(fontSize()))

  // Collapsed regions: a Set of start-line indices (0-based) that are folded.
  const [collapsed, setCollapsed] = createStore<Record<number, boolean>>({})

  // One incremental line model feeds fold scanning, layout and the per-line highlight rows.
  const editorDocument = createMemo<EditorDocument>(
    (previous) => updateEditorDocument(previous, editorValue()),
    createEditorDocument(""),
  )

  const blocks = createMemo(() => foldableBlocksInLines(editorDocument().lines))

  const foldMap = createMemo(() => {
    const map = new Map<number, number>()

    for (const block of blocks()) map.set(block.startLine, block.endLine)

    return map
  })

  const hidden = createMemo(() => hiddenLines(collapsed, blocks()))

  // Reusing unchanged FoldLine objects keeps the keyed gutter rows alive across keystrokes.
  const foldLayout = createMemo<FoldLayout>(
    (previous) => buildLayoutFromLines(editorDocument().lines, hidden(), previous),
    buildLayoutFromLines([], new Set()),
  )

  const folded = () => hidden().size > 0

  const [lineHeights, setLineHeights] = createStore<Record<number, number>>({})
  let codeRef: HTMLDivElement | undefined
  let measureFrame: number | undefined

  const measureAll = () => {
    if (!codeRef) return
    const next: Record<number, number> = {}

    codeRef.querySelectorAll<HTMLElement>("[data-editor-line]").forEach((node) => {
      const number = Number(node.dataset.editorLine)
      const height = node.offsetHeight

      if (number && height > 0) next[number] = height
    })

    setLineHeights(reconcile(next))
  }

  const measureLine = (number: number) => {
    if (!codeRef || number <= 0) return
    const node = codeRef.querySelector<HTMLElement>(`[data-editor-line="${number}"]`)
    const height = node?.offsetHeight ?? 0

    if (height > 0 && lineHeights[number] !== height) setLineHeights(number, height)
  }

  const scheduleMeasure = () => {
    if (measureFrame !== undefined) cancelAnimationFrame(measureFrame)
    measureFrame = requestAnimationFrame(() => {
      measureFrame = undefined
      measureAll()
    })
  }

  // Re-measure wrapped rows when the width, zoom or fold set changes. A keystroke measures only its own line.
  createKeyed(
    () => ({
      path: path(),
      wrap: softWrap(),
      size: fontSize(),
      folds: hidden().size,
      rows: foldLayout().lines.length,
    }),
    scheduleMeasure,
    {
      equals: (previous, next) =>
        previous.path === next.path &&
        previous.wrap === next.wrap &&
        previous.size === next.size &&
        previous.folds === next.folds &&
        previous.rows === next.rows,
    },
  )

  onCleanup(() => {
    if (measureFrame !== undefined) cancelAnimationFrame(measureFrame)
  })

  createResizeObserver(
    () => codeRef,
    () => scheduleMeasure(),
  )

  // Write the DOM only when the model really differs from what the user already typed.
  createKeyed(foldLayout, (current) => {
    if (editorRef && editorRef.value !== current.text) editorRef.value = current.text
  })

  const toggleCollapse = (startLine: number) => {
    setCollapsed(startLine, (prev) => !prev)
    dispatchGhost({ type: "dismiss" })
    dispatchIntent({ type: "dismiss" })

    // Folding shortens the textarea content, so the browser clamps its scroll. Re-read it after layout.
    requestAnimationFrame(() => {
      if (!editorRef) return

      setScrollY(editorRef.scrollTop)
      setScrollX(editorRef.scrollLeft)
      scheduleMeasure()
    })
  }

  const applyDisplayEdit = (nextDisplay: string) => {
    const current = foldLayout()

    const result = editFromDisplay({
      real: editorValue(),
      display: current.text,
      nextDisplay,
      layout: current,
      folds: collapsed,
    })

    if (result.folds !== collapsed) setCollapsed(reconcile(result.folds))
    edit(result.text)
    setAgentDiff(undefined)

    return result.displayCaret
  }

  const [ghost, setGhost] = createSignal<GhostTextState>(createGhostTextState(ctx.stores.editor.value.ghostText))
  const [ghostError, setGhostError] = createSignal<string | undefined>()
  const [intentError, setIntentError] = createSignal<string | undefined>()
  const [scrollX, setScrollX] = createSignal(0)
  const [scrollY, setScrollY] = createSignal(0)

  const [intent, setIntent] = createSignal<IntentCodingState>(
    createIntentCodingState(ctx.stores.editor.value.intentCoding),
  )

  const [intentInput, setIntentInput] = createSignal("")

  type AgentChange = ContentDiff & { readonly before: string; readonly after: string }

  const [agentDiff, setAgentDiff] = createSignal<AgentChange>()
  let localWrittenText: string | undefined
  let expectedWrite: string | undefined
  let pendingBase: string | undefined
  let permissionPending = false
  let pendingPermissionRequestID: string | undefined

  // SAFETY: the declared session store's persisted handle has the same value/update shape as ChangeStore.
  const changeStore = ctx.stores.changes(props.session) as ChangeStore

  /** The session's live agent activity, so the inline review actions hide while code is changing. */
  const codingActivity = () => changeStore.value?.activity

  /** Real line number to its row in the folded text, so marks stay beside the code when blocks are collapsed. */
  const displayRows = createMemo(() => new Map(foldLayout().lines.map((line, index) => [line.number, index])))

  /** The nearest visible row for a real line, so a hunk inside a folded block still gets its actions. */
  const displayRowFor = (line: number) => {
    const rows = displayRows()

    for (let current = line; current >= 1; current--) {
      const row = rows.get(current)

      if (row !== undefined) return row
    }

    return 0
  }

  const removedRuns = createMemo(() => {
    const change = agentDiff()

    if (!change) return []

    const lines = foldLayout().lines

    const runs = change.removedRuns.length > 0
      ? change.removedRuns
      : change.removed > 0
        ? [
            // SAFETY: empty removed-run text array for the fallback synthetic run.
            { line: Math.max(1, change.removedLines.size > 0 ? Math.min(...change.removedLines) : 1), lines: [] as readonly string[] }
          ]
        : []

    return runs.map((run) => ({
      line: lines[displayRowFor(run.line)]?.number ?? lines[0]?.number ?? 1,
      lines: run.lines,
    }))
  })

  const removedByLine = createMemo(() => new Map(removedRuns().map((run) => [run.line, run])))

  /** One accept/reject pair per changed block, anchored to a visible real line. */
  const hunkActions = createMemo(() =>
    (agentDiff()?.hunks ?? []).map((hunk) => ({
      hunk,
      line: foldLayout().lines[displayRowFor(hunk.newStart + 1)]?.number ?? foldLayout().lines[0]?.number ?? 1,
    })),
  )

  const reviewOneHunk = async (hunk: DiffHunk, action: "accept" | "reject") => {
    const current = agentDiff()
    const target = path()

    if (!current || !target) return

    const next = reviewHunk(current.before, current.after, hunk, action)
    const diff = contentDiff(next.before, next.after)
    const empty = diff.added === 0 && diff.removed === 0

    shared.draft.clear(props.session.key, target)
    pendingBase = empty ? undefined : next.before
    setAgentDiff(empty ? undefined : { ...diff, ...next })

    if (empty) removeChange(changeStore, target)
    else
      upsertChange(changeStore, {
        path: target,
        before: next.before,
        after: next.after,
        added: diff.added,
        removed: diff.removed,
      })

    if (action === "accept") {
      if (empty) ctx.toast.show({ variant: "success", title: ctx.t("view.agentChange.kept") })

      return
    }

    // Pre-write (permission pending): don't write to disk; the permission reply commits later.
    if (permissionPending) return

    // The sync that follows our own write must not read as another agent edit.
    expectedWrite = next.after

    try {
      await props.session.server.client.experimental.file.write({
        path: target,
        location: { directory: props.session.location?.directory ?? props.screen.file.root },
        payload: new TextEncoder().encode(next.after),
      })
      await props.screen.file.sync(target, { force: true, silent: true })
    } catch (cause) {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("common.requestFailed"),
        description: cause instanceof Error ? cause.message : String(cause),
      })
    }
  }

  const sendIntentChat = () => {
    const text = intentInput().trim()

    if (!text) return

    const state = intent()
    const offset = editorRef?.selectionStart ?? 0

    if (state.status === "ready") dispatchIntent({ type: "chat.open", attempt: state.attempt, offset })
    else if (state.status === "idle") dispatchIntent({ type: "chat.open", attempt: state.issued, offset })

    dispatchIntent({ type: "chat.input", text })
    dispatchIntent({ type: "chat.send" })
    setIntentInput("")
  }

  // One timer for every activity source, reset by the next operation; no per-source timers.
  let codingTimer: number | undefined

  const showCodingActivity = (operation: CodingOperation) => {
    setActivity(changeStore, operation)

    if (codingTimer) window.clearTimeout(codingTimer)

    codingTimer = window.setTimeout(() => setActivity(changeStore, undefined), 2400)
  }

  const activityEvents = new AbortController()

  void (async () => {
    for await (const event of props.session.server.client.event.subscribe({
      types: ["filesystem.operation", "filesystem.changed"],
      signal: activityEvents.signal,
    })) {
      const operation = codingActivityFromEvent(event, props.session.id)

      if (operation) showCodingActivity(operation)

      const changed =
        event.type === "filesystem.changed" || event.type === "filesystem.operation" ? event.data.file : undefined

      if (!changed) continue

      const target = path()

      // Re-read through this session's own server. The app-wide watcher can miss a different server, an absolute path
      // or a disabled file watcher, which leaves the editor stale until a restart.
      if (target && sameFilePath(file.resolve(changed), target))
        await props.screen.file.sync(target, { force: true, silent: true })
    }
  })().catch(() => undefined)

  onCleanup(() => activityEvents.abort())

  // Permission asks for the open file show the proposed diff before anything is written.
  const permissionEvents = new AbortController()
  void (async () => {
    for await (const event of props.session.server.client.event.subscribe({
      types: ["permission.asked"],
      signal: permissionEvents.signal,
    })) {
      // SAFETY: event.data is a typed union over event kinds; the filesystem events carry an optional file path.
      const data = event.data as {
        sessionID?: string
        action?: string
        resources?: string[]
        metadata?: { files?: Array<{ file?: string; patch?: string; additions?: number; deletions?: number; status?: string }> }
      }

      if (data?.sessionID !== props.session.id) continue

      if (data.action !== "edit") continue

      const target = path()

      if (!target) continue
      const file = data.metadata?.files?.find((entry) => entry.file === target)

      if (!file?.patch) continue

      const before = editorValue() || (props.screen.file.get(target)?.content?.content ?? "")
      const { applyPatch } = await import("diff")
      const after = applyPatch(before, file.patch)

      if (after === false) continue

      const change: AgentChange = { ...contentDiff(before, after), before, after }
      const empty = change.added === 0 && change.removed === 0

      if (empty) continue

      permissionPending = true
      // SAFETY: event.data has an optional id field for permission.asked events.
      pendingPermissionRequestID = (data as { id?: string }).id
      pendingBase = before
      setAgentDiff(change)
      upsertChange(changeStore, {
        path: target,
        before,
        after,
        added: change.added,
        removed: change.removed,
        created: file.status === "added",
        permissionRequestID: pendingPermissionRequestID,
      })
      showCodingActivity({ path: target, kind: change.added === 0 && change.removed > 0 ? "delete" : "change" })
      // Scroll to the first changed line so the review is visible.
      const firstChanged = change.addedLines.size > 0 ? Math.min(...change.addedLines) : 1

      if (editorRef) editorRef.scrollTop = Math.max(0, (firstChanged - 1) * lineHeight())
    }
  })().catch(() => undefined)
  onCleanup(() => permissionEvents.abort())

  // Coming back to a tab is another chance to pick up writes whose events were missed.
  createKeyed(active, (shown) => {
    if (!shown) return

    const target = path()

    if (target) void props.screen.file.sync(target, { force: true, silent: true })
  })

  // A disk change that is not our own save came from the agent: show it as a green/red diff.
  let lastDisk: { path: string; text: string } | undefined

  createKeyed(contents, (text) => {
    const target = path()
    // The baseline only means something for the same file, so another tab starts without one.
    const previous = lastDisk?.path === target ? lastDisk.text : undefined

    lastDisk = target === undefined ? undefined : { path: target, text }

    // An empty-to-loaded transition is the first read of a tab, not an agent edit.
    if (previous === undefined || previous === "" || text === "" || text === previous) return

    if (expectedWrite !== undefined && text === expectedWrite) {
      expectedWrite = undefined

      return
    }

    if (localWrittenText !== undefined && text === localWrittenText) {
      localWrittenText = undefined
      pendingBase = undefined

      if (target) removeChange(changeStore, target)

      return
    }

    // A restore from the composer writes the pre-agent text back: that is the review ending, not a new agent edit.
    if (pendingBase !== undefined && text === pendingBase) {
      setAgentDiff(undefined)
      pendingBase = undefined

      if (target) removeChange(changeStore, target)

      return
    }

    // Keep the first pre-agent snapshot until review finishes, so several writes become several visible hunks.
    pendingBase ??= previous
    const change: AgentChange = { ...contentDiff(pendingBase, text), before: pendingBase, after: text }

    setAgentDiff((current) => (current?.before === change.before && current.after === change.after ? current : change))

    if (target) {
      upsertChange(changeStore, {
        path: target,
        before: change.before,
        after: change.after,
        added: change.added,
        removed: change.removed,
      })

      // The disk event alone may be the only signal for a direct write, so animate from the diff too.
      showCodingActivity({ path: target, kind: change.added === 0 && change.removed > 0 ? "delete" : "change" })
      // Scroll to the first changed line so the review is visible.
      const firstChanged = change.addedLines.size > 0 ? Math.min(...change.addedLines) : 1

      if (editorRef) editorRef.scrollTop = Math.max(0, (firstChanged - 1) * lineHeight())
    }
  })

  // When the open file leaves the pending set, the review is done and its inline marks clear with it.
  createKeyed(
    () => Boolean(changeStore.value?.files.some((file) => file.path === path())),
    () => undefined,
    {
      otherwise: () => {
        setAgentDiff(undefined)
        pendingBase = undefined
        permissionPending = false
        pendingPermissionRequestID = undefined
      },
    },
  )

  onCleanup(() => {
    if (codingTimer) window.clearTimeout(codingTimer)

    if (codingActivity()) setActivity(changeStore, undefined)
  })

  const showIntentError = (message: string) => {
    setIntentError(message)
    window.setTimeout(() => setIntentError(undefined), 6000)
  }

  const cancelGhost = () => {
    clearTimeout(ghostTimer)
    ghostTimer = undefined
    ghostController?.abort()
    ghostController = undefined
  }

  function runGhost(effect: GhostTextEffect) {
    if (effect.type === "cancel") return cancelGhost()

    // A pending request carries a display offset; real offsets only agree when nothing is folded.
    if (folded()) return

    if (effect.type === "debounce") {
      clearTimeout(ghostTimer)
      ghostTimer = setTimeout(() => {
        if (!editorRef) return

        dispatchGhost({ type: "debounce.fired", attempt: effect.attempt, offset: editorRef.selectionStart })
      }, effect.delayMs)

      return
    }

    const target = path()
    const text = editorValue()

    // Nothing to continue: no file, not editable, at the file start, or only whitespace before the caret.
    if (!target || !canEdit() || effect.offset <= 0 || !text.slice(0, effect.offset).trim()) {
      dispatchGhost({ type: "failed", attempt: effect.attempt })

      return
    }

    const controller = new AbortController()
    ghostController = controller

    const completionModel = props.screen.composer.model()

    // Never fall back to the server's default model: completion must use the model chosen in the chat.
    if (!completionModel) {
      setGhostError(ctx.t("view.ghostNoModel"))
      window.setTimeout(() => setGhostError(undefined), 6000)
      dispatchGhost({ type: "failed", attempt: effect.attempt })

      return
    }

    const request = {
      prompt: ghostPrompt(ghostRequest(text, effect.offset, target, language())),
      model: {
        providerID: completionModel.providerID,
        id: completionModel.modelID,
        variant: completionModel.variant,
      },
    }

    void props.session.server.client.experimental.generate.text(request, { signal: controller.signal }).then(
      (result) => {
        setGhostError(undefined)
        dispatchGhost({ type: "resolved", attempt: effect.attempt, text: sanitizeGhost(result.text) })
      },
      (error) => {
        setGhostError(error instanceof Error ? error.message : String(error))
        window.setTimeout(() => setGhostError(undefined), 6000)
        dispatchGhost({ type: "failed", attempt: effect.attempt })
      },
    )
  }

  function dispatchGhost(event: GhostTextEvent) {
    const next = transitionGhostText(ghost(), event)

    setGhost(next.state)
    next.effects.forEach(runGhost)
  }

  function dispatchIntent(event: IntentCodingEvent) {
    const next = transitionIntentCoding(intent(), event)

    setIntent(next.state)
    next.effects.forEach((effect) => {
      if (effect.type === "cancel") {
        clearTimeout(intentTimer)
        intentTimer = undefined

        return
      }

      if (folded()) return

      if (effect.type === "debounce") {
        clearTimeout(intentTimer)
        intentTimer = setTimeout(() => {
          if (!editorRef) return

          dispatchIntent({ type: "debounce.fired", attempt: effect.attempt, offset: editorRef.selectionStart })
        }, effect.delayMs)

        return
      }

      if (effect.type === "chat.request") {
        const target = path()
        const text = editorValue()

        if (!target || !canEdit()) {
          showIntentError(ctx.t("view.intentUnavailable"))
          dispatchIntent({ type: "chat.failed", attempt: effect.attempt })

          return
        }

        const completionModel = props.screen.composer.model()

        if (!completionModel) {
          showIntentError(ctx.t("view.intentNoModel"))
          dispatchIntent({ type: "chat.failed", attempt: effect.attempt })

          return
        }

        const prompt = chatPrompt(intentRequest(text, effect.offset, target, language()), effect.text)

        const request = {
          prompt,
          model: {
            providerID: completionModel.providerID,
            id: completionModel.modelID,
            variant: completionModel.variant,
          },
        }

        void props.session.server.client.experimental.generate.text(request, {}).then(
          (result) => {
            const suggestion = sanitizeIntent(result.text)

            if (!suggestion.explanation && !suggestion.code) {
              showIntentError(ctx.t("view.intentEmpty"))
              dispatchIntent({ type: "chat.failed", attempt: effect.attempt })

              return
            }

            setIntentError(undefined)
            dispatchIntent({ type: "chat.resolved", attempt: effect.attempt, suggestion })
          },
          (error) => {
            showIntentError(error instanceof Error ? error.message : String(error))
            dispatchIntent({ type: "chat.failed", attempt: effect.attempt })
          },
        )

        return
      }

      if (effect.type === "request") {
        const target = path()
        const text = editorValue()

        if (!target || !canEdit()) {
          showIntentError(ctx.t("view.intentUnavailable"))
          dispatchIntent({ type: "failed", attempt: effect.attempt })

          return
        }

        const completionModel = props.screen.composer.model()

        if (!completionModel) {
          showIntentError(ctx.t("view.intentNoModel"))
          dispatchIntent({ type: "failed", attempt: effect.attempt })

          return
        }

        const request = {
          prompt: intentPrompt(intentRequest(text, effect.offset, target, language())),
          model: {
            providerID: completionModel.providerID,
            id: completionModel.modelID,
            variant: completionModel.variant,
          },
        }

        void props.session.server.client.experimental.generate.text(request, {}).then(
          (result) => {
            const suggestion = sanitizeIntent(result.text)

            if (!suggestion.explanation && !suggestion.code) {
              showIntentError(ctx.t("view.intentEmpty"))
              dispatchIntent({ type: "failed", attempt: effect.attempt })

              return
            }

            setIntentError(undefined)
            dispatchIntent({ type: "resolved", attempt: effect.attempt, suggestion })
          },
          (error) => {
            showIntentError(error instanceof Error ? error.message : String(error))
            dispatchIntent({ type: "failed", attempt: effect.attempt })
          },
        )
      }
    })
  }

  const acceptGhost = (textarea: HTMLTextAreaElement) => {
    if (folded()) return

    const state = ghost()

    if (
      state.status !== "ready" ||
      textarea.selectionStart !== textarea.selectionEnd ||
      textarea.selectionStart !== state.offset
    )
      return

    const start = textarea.selectionStart
    const value = textarea.value

    edit(value.slice(0, start) + state.text + value.slice(textarea.selectionEnd))
    dispatchGhost({ type: "accepted", attempt: state.attempt })
    showCodingActivity({ path: path(), kind: "change" })

    requestAnimationFrame(() => {
      const caret = start + state.text.length

      textarea.setSelectionRange(caret, caret)
    })
  }

  const acceptIntent = (textarea: HTMLTextAreaElement, code: string, blockIndex?: number) => {
    if (folded()) return

    const state = intent()

    if (state.status !== "ready") return

    const offset = intentCodingOffset(state)

    if (textarea.selectionStart !== textarea.selectionEnd || textarea.selectionStart !== offset) return

    const start = textarea.selectionStart
    const value = textarea.value

    edit(value.slice(0, start) + code + value.slice(textarea.selectionEnd))
    dispatchIntent(
      blockIndex === undefined
        ? { type: "accepted", attempt: state.attempt }
        : { type: "block.accept", attempt: state.attempt, index: blockIndex },
    )
    showCodingActivity({ path: path(), kind: "change" })

    requestAnimationFrame(() => {
      const caret = start + code.length

      textarea.setSelectionRange(caret, caret)
    })
  }

  createKeyed(
    () => ctx.stores.editor.value.ghostText,
    (enabled) => {
      setGhostError(undefined)
      dispatchGhost({ type: "setting.changed", enabled })
    },
    {
      // A false key runs `otherwise`, so turning the setting off must be handled there.
      otherwise: () => {
        setGhostError(undefined)
        dispatchGhost({ type: "setting.changed", enabled: false })
      },
    },
  )

  createKeyed(
    () => ctx.stores.editor.value.intentCoding,
    (enabled) => {
      setIntentError(undefined)
      dispatchIntent({ type: "setting.changed", enabled })
    },
    {
      otherwise: () => {
        setIntentError(undefined)
        dispatchIntent({ type: "setting.changed", enabled: false })
      },
    },
  )

  const resetEditorScroll = () => {
    setScrollX(0)
    setScrollY(0)
    setCollapsed(reconcile({}))

    if (editorRef) {
      editorRef.scrollTop = 0
      editorRef.scrollLeft = 0
    }
  }

  // A suggestion belongs to the text it was requested for, so a different file drops it.
  createKeyed(
    () => path(),
    () => {
      setGhostError(undefined)
      setIntentError(undefined)
      setAgentDiff(undefined)
      dispatchGhost({ type: "dismiss" })
      dispatchIntent({ type: "dismiss" })
      resetEditorScroll()
    },
    {
      otherwise: () => {
        setGhostError(undefined)
        setAgentDiff(undefined)
        dispatchGhost({ type: "dismiss" })
        dispatchIntent({ type: "dismiss" })
        resetEditorScroll()
      },
    },
  )

  onCleanup(() => {
    cancelGhost()
    clearTimeout(intentTimer)
  })

  makeEventListener(window, "keydown", (event: KeyboardEvent) => {
    if (!canEdit() || !active()) return

    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return

    event.preventDefault()
    saveEdit()
  })

  // Only languages the highlighter knows are used; everything else falls back to plain text.
  const extensionLanguage = new Map(
    Object.entries({
      c: "c",
      cc: "cpp",
      cpp: "cpp",
      cs: "csharp",
      css: "css",
      dockerfile: "dockerfile",
      go: "go",
      h: "c",
      hpp: "cpp",
      html: "html",
      java: "java",
      js: "javascript",
      json: "json",
      jsx: "javascript",
      kt: "kotlin",
      md: "markdown",
      php: "php",
      py: "python",
      rb: "ruby",
      rs: "rust",
      scss: "scss",
      sh: "bash",
      sql: "sql",
      swift: "swift",
      toml: "toml",
      ts: "typescript",
      tsx: "typescript",
      xml: "xml",
      yaml: "yaml",
      yml: "yaml",
    } satisfies Record<string, Lang>),
  )

  const language = createMemo<Lang>(() => {
    const extension = (path() ?? "").split(".").pop()?.toLowerCase() ?? ""
    const candidate = extensionLanguage.get(extension) ?? "text"

    return isSupportedLanguage(candidate) ? candidate : "text"
  })

  // Colors stay live while typing: only the lines an edit touched are re-tokenized, with lexer state preserved.
  const highlighter = new EditorHighlighter(tokenStyle)

  onCleanup(() => highlighter.dispose())

  const [selection, setSelection] = createSignal({ start: 0, end: 0 })

  const tokenLines = createMemo(() => highlighter.updateLines(foldLayout().text, language()))

  const bracketMatch = createMemo(() => {
    const range = selection()

    if (range.start !== range.end) return undefined

    return matchingBracket(foldLayout().text, range.start)
  })

  const segmentsForLine = (line: FoldLine, index: number): readonly RenderSegment[] => {
    const match = bracketMatch()

    const positions = match
      ? [match.open, match.close].flatMap((offset) =>
          offset >= line.displayStart && offset < line.displayStart + line.length
            ? [offset - line.displayStart]
            : [],
        )
      : []

    const tokens = markBracketMatches(tokenLines()[index] ?? [], positions)
    const suggestion = folded() ? "" : (ghostTextSuggestion(ghost()) ?? "")

    if (!suggestion) return tokens
    const at = ghostTextOffset(ghost()) - line.displayStart

    if (at < 0 || at > line.length) return tokens

    return insertGhostAt(tokens, at, suggestion)
  }

  const syncSelection = (textarea: HTMLTextAreaElement) => {
    setSelection({ start: textarea.selectionStart, end: textarea.selectionEnd })
  }

  const activeLine = createMemo(() => {
    const range = selection()

    if (range.start !== range.end) return undefined

    return displayLineAt(foldLayout(), range.start)?.number
  })

  const caret = createMemo(() => {
    const offset = selection().start
    const line = displayLineAt(foldLayout(), offset)

    if (!line) return { line: 1, column: 1 }

    return { line: line.number, column: Math.max(1, offset - line.displayStart + 1) }
  })

  const visibleNumbers = createMemo(
    () => foldLayout().lines.map((line) => line.number),
    undefined,
    { equals: (previous, next) => previous.length === next.length && previous.every((value, index) => value === next[index]) },
  )

  const rowIndex = createMemo(() => {
    const map = new Map<number, number>()
    visibleNumbers().forEach((number, index) => map.set(number, index))

    return map
  })

  const guideColumnsFor = (number: number) => {
    const index = rowIndex().get(number)

    if (index === undefined) return []
    const line = foldLayout().lines[index]

    if (!line) return []

    return indentGuideColumns(foldLayout().text.slice(line.displayStart, line.displayStart + line.length))
  }

  const addedBands = createMemo(() => {
    const diff = agentDiff()

    if (!diff) return []

    return foldLayout().lines.filter((line) => diff.addedLines.has(line.number)).map((line) => line.number)
  })

  const removedBands = createMemo(() => {
    if (!agentDiff()) return []

    const removed = removedByLine()

    return foldLayout().lines.filter((line) => removed.has(line.number)).map((line) => line.number)
  })

  const dirty = createMemo(() => {
    const target = path()

    return target ? shared.draft.dirty(props.session.key, target) : false
  })

  const lineTops = createMemo(() => {
    const tops = new Map<number, number>()
    let top = EDITOR_PADDING_TOP

    for (const line of foldLayout().lines) {
      tops.set(line.number, top)
      top += lineHeights[line.number] ?? lineHeight()
    }

    return tops
  })

  const selectedLines = createMemo<LineRange | null>(() => {
    const p = path()

    if (!p) return null

    if (file.ready()) return file.selection.get(p) ?? null

    return shared.handoff.get(props.session.key, p) ?? null
  })

  // The sessions the view showed last, so a session switch still stores the offset the user left the previous one at.
  const shown: ShownSessions = { current: props.session }

  const scrollSync = createScrollSync({
    context: () => {
      if (props.session.key !== shown.current.key) shown.previous = shown.current
      shown.current = props.session

      return {
        sessionKey: props.session.key,
        scrollKey: key(),
        loaded: Boolean(current()?.loaded),
        fileReady: file.ready(),
        layoutReady: layout.ready() && props.session.location !== undefined,
        shown: active(),
      }
    },
    get: () => layout.scroll.get(props.session, key()),
    write: (sessionKey, scrollKey, position) => {
      const session = [props.session, shown.previous].find((item) => item?.key === sessionKey)

      if (session) layout.scroll.set(session, scrollKey, position)
    },
  })

  // Editor-only zoom. The CSS variable on the editor root drives every layer; the rest of the app never scales.
  let zoomTimer: number | undefined
  let zoomDelta = 0
  const [zoomNotice, setZoomNotice] = createSignal<number>()

  const applyFontSize = (size: number) => {
    const next = clampFontSize(size)

    ctx.stores.editor.update((draft) => {
      draft.fontSize = next
    })
    setZoomNotice(next)

    if (zoomTimer !== undefined) window.clearTimeout(zoomTimer)
    zoomTimer = window.setTimeout(() => setZoomNotice(undefined), 900)
  }

  const adjustZoom = (delta: number) => applyFontSize(fontSize() + delta)
  const resetZoom = () => applyFontSize(EDITOR_FONT_SIZE)

  const toggleWordWrap = () => {
    ctx.stores.editor.update((draft) => {
      draft.wordWrap = !(draft.wordWrap ?? true)
    })
  }

  const handleEditorWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return

    event.preventDefault()
    event.stopPropagation()

    if (event.deltaY === 0) return
    zoomDelta += event.deltaY

    if (Math.abs(zoomDelta) < 8) return
    applyFontSize(fontSize() + (zoomDelta < 0 ? 1 : -1))
    zoomDelta = 0
  }

  // Scroll sync is throttled to one paint per frame, and the textarea remains the native scrolling element.
  let scrollFrame: number | undefined
  let pendingScrollX = 0
  let pendingScrollY = 0

  const handleEditorScroll = (event: Event & { currentTarget: HTMLTextAreaElement }) => {
    pendingScrollX = event.currentTarget.scrollLeft
    pendingScrollY = event.currentTarget.scrollTop
    dispatchGhost({ type: "dismiss" })
    dispatchIntent({ type: "dismiss" })

    if (scrollFrame !== undefined) return
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = undefined
      setScrollX(pendingScrollX)
      setScrollY(pendingScrollY)
    })
  }

  const revealOffset = (textarea: HTMLTextAreaElement, offset: number) => {
    const line = displayLineAt(foldLayout(), offset)

    if (!line) return
    const top = lineTops().get(line.number) ?? EDITOR_PADDING_TOP
    const height = lineHeights[line.number] ?? lineHeight()
    const viewTop = textarea.scrollTop
    const viewBottom = viewTop + textarea.clientHeight

    if (top < viewTop) textarea.scrollTop = Math.max(0, top - EDITOR_PADDING_TOP)
    else if (top + height > viewBottom) textarea.scrollTop = Math.max(0, top - textarea.clientHeight / 2 + height / 2)
  }

  const applyTextCommand = (textarea: HTMLTextAreaElement, command: TextCommand) => {
    if (folded()) return false
    textarea.focus()
    textarea.setSelectionRange(command.start, command.end)

    const applied =
      command.text.length === 0
        ? command.start !== command.end && document.execCommand("delete")
        : document.execCommand("insertText", false, command.text)

    if (!applied) {
      const next = textarea.value.slice(0, command.start) + command.text + textarea.value.slice(command.end)

      edit(next)
      textarea.value = next
    }

    textarea.setSelectionRange(command.selectionStart, command.selectionEnd)
    syncSelection(textarea)
    requestAnimationFrame(() => measureLine(displayLineAt(foldLayout(), command.selectionStart)?.number ?? 0))

    return true
  }

  const insertTextAtCaret = (textarea: HTMLTextAreaElement, text: string) => {
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    textarea.focus()

    if (!document.execCommand("insertText", false, text)) {
      const next = textarea.value.slice(0, start) + text + textarea.value.slice(end)

      edit(next)
      textarea.value = next
    }

    const caretAt = start + text.length

    textarea.setSelectionRange(caretAt, caretAt)
    syncSelection(textarea)
    requestAnimationFrame(() => measureLine(displayLineAt(foldLayout(), caretAt)?.number ?? 0))
  }

  // Find bar for editable text. Read-only files keep their own find through `state.find`.
  type EditorFindState = {
    query: string
    matches: number[]
    index: number
    pos: { top: number; right: number }
  }

  const [editorFind, setEditorFind] = createSignal<EditorFindState>()
  let findInput: HTMLInputElement | undefined

  const selectFindMatch = (start: number, query: string) => {
    const textarea = editorRef

    if (!textarea) return
    textarea.setSelectionRange(start, start + query.length)
    syncSelection(textarea)
    revealOffset(textarea, start)
  }

  const openEditorFind = () => {
    const textarea = editorRef

    if (!textarea) return
    const rect = (codeRef ?? textarea).getBoundingClientRect()
    const current = untrack(editorFind)

    const selected =
      textarea.selectionStart !== textarea.selectionEnd ? textarea.value.slice(textarea.selectionStart, textarea.selectionEnd) : ""

    const query = selected || current?.query || ""
    const matches = findMatches(textarea.value, query)
    const index = matches.length > 0 ? 0 : -1

    setEditorFind({
      query,
      matches,
      index,
      pos: { top: Math.round(rect.top) + 8, right: Math.round(window.innerWidth - rect.right) + 12 },
    })

    if (index >= 0) selectFindMatch(matches[index], query)

    requestAnimationFrame(() => {
      findInput?.focus()
      findInput?.select()
    })
  }

  const closeEditorFind = () => {
    setEditorFind(undefined)
    editorRef?.focus()
  }

  const updateEditorFind = (query: string) => {
    const textarea = editorRef
    const matches = findMatches(textarea?.value ?? "", query)
    const from = textarea?.selectionStart ?? 0
    const nextIndex = matches.length > 0 ? Math.max(0, matches.findIndex((match) => match >= from)) : -1

    setEditorFind((current) => {
      if (!current) return current

      return {
        ...current,
        query,
        matches,
        index: nextIndex === -1 && matches.length > 0 ? 0 : nextIndex,
      }
    })

    if (nextIndex >= 0) selectFindMatch(matches[nextIndex], query)
  }

  const stepEditorFind = (direction: -1 | 1) => {
    const current = editorFind()

    if (!current || current.matches.length === 0) return
    const index = (current.index + direction + current.matches.length) % current.matches.length

    setEditorFind({ ...current, index })
    selectFindMatch(current.matches[index], current.query)
  }

  // Go-to-line overlay in the breadcrumb bar.
  const [goToLine, setGoToLine] = createSignal<string>()
  let goToInput: HTMLInputElement | undefined

  const openGoToLine = () => {
    setGoToLine("")

    requestAnimationFrame(() => {
      goToInput?.focus()
      goToInput?.select()
    })
  }

  const closeGoToLine = () => {
    setGoToLine(undefined)
    editorRef?.focus()
  }

  const commitGoToLine = () => {
    const target = Number(goToLine())
    const textarea = editorRef

    if (!textarea || !Number.isFinite(target)) return closeGoToLine()
    const lineNumber = Math.min(Math.max(Math.round(target), 1), editorDocument().lines.length)
    const row = displayRows().get(lineNumber) ?? displayRowFor(lineNumber)
    const line = foldLayout().lines[row]

    if (!line) return closeGoToLine()
    textarea.focus()
    textarea.setSelectionRange(line.displayStart, line.displayStart)
    syncSelection(textarea)
    revealOffset(textarea, line.displayStart)
    closeGoToLine()
  }

  const handleEditorKeyDown = (event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) => {
    const textarea = event.currentTarget
    const key = event.key
    const mod = event.metaKey || event.ctrlKey
    const blocks = intentCodingBlocks(intent())

    if (mod && !event.altKey) {
      if (key === "=" || key === "+") {
        event.preventDefault()
        adjustZoom(1)

        return
      }

      if (key === "-") {
        event.preventDefault()
        adjustZoom(-1)

        return
      }

      if (key === "0") {
        event.preventDefault()
        resetZoom()

        return
      }

      if (key.toLowerCase() === "g") {
        event.preventDefault()
        openGoToLine()

        return
      }

      if (key.toLowerCase() === "d") {
        event.preventDefault()
        const next = nextOccurrence(textarea.value, textarea.selectionStart, textarea.selectionEnd)

        if (next) {
          textarea.setSelectionRange(next.start, next.end)
          syncSelection(textarea)
          revealOffset(textarea, next.start)
        }

        return
      }

      if (key === "/") {
        event.preventDefault()
        applyTextCommand(
          textarea,
          toggleLineComments(textarea.value, textarea.selectionStart, textarea.selectionEnd, language()),
        )

        return
      }
    }

    if (event.altKey && !mod) {
      if (key.toLowerCase() === "z") {
        event.preventDefault()
        toggleWordWrap()

        return
      }

      if (event.shiftKey && key === "ArrowDown") {
        event.preventDefault()
        applyTextCommand(textarea, duplicateLines(textarea.value, textarea.selectionStart, textarea.selectionEnd))

        return
      }

      if (!event.shiftKey && (key === "ArrowUp" || key === "ArrowDown")) {
        event.preventDefault()

        const command = moveLines(
          textarea.value,
          textarea.selectionStart,
          textarea.selectionEnd,
          key === "ArrowUp" ? -1 : 1,
        )

        if (command) applyTextCommand(textarea, command)

        return
      }
    }

    if (key === "Tab" && !mod && !event.altKey) {
      if (
        !event.shiftKey &&
        textarea.selectionStart === textarea.selectionEnd &&
        blocks.length > 0
      ) {
        event.preventDefault()
        acceptIntent(textarea, blocks.join("\n"))

        return
      }

      if (
        !event.shiftKey &&
        textarea.selectionStart === textarea.selectionEnd &&
        ghost().status === "ready"
      ) {
        event.preventDefault()
        acceptGhost(textarea)

        return
      }

      event.preventDefault()

      if (textarea.selectionStart === textarea.selectionEnd && !event.shiftKey) insertTextAtCaret(textarea, "  ")
      else
        applyTextCommand(
          textarea,
          indentLines(textarea.value, textarea.selectionStart, textarea.selectionEnd, event.shiftKey),
        )

      return
    }

    if (key === "Escape") {
      event.preventDefault()

      if (blocks.length > 0) dispatchIntent({ type: "dismiss" })
      else if (ghost().status === "ready") dispatchGhost({ type: "dismiss" })

      return
    }

    if (key === "Enter" && !mod && !event.altKey && !event.shiftKey && !event.isComposing) {
      if (folded() || textarea.selectionStart !== textarea.selectionEnd) return
      const start = textarea.selectionStart
      const value = textarea.value
      const lineStart = value.lastIndexOf("\n", start - 1) + 1
      const indent = value.slice(lineStart).match(/^\s*/)?.[0] ?? ""
      const previous = value[start - 1]
      const extra = previous === "{" || previous === "[" || previous === "(" ? "  " : ""

      event.preventDefault()
      insertTextAtCaret(textarea, `\n${indent}${extra}`)

      return
    }

    if (key === "Backspace" && !mod && !event.altKey && textarea.selectionStart === textarea.selectionEnd) {
      const start = textarea.selectionStart
      const open = textarea.value[start - 1]
      const close = textarea.value[start]

      const paired =
        (open === "(" && close === ")") ||
        (open === "[" && close === "]") ||
        (open === "{" && close === "}") ||
        (open === '"' && close === '"') ||
        (open === "'" && close === "'") ||
        (open === "`" && close === "`")

      if (paired) {
        event.preventDefault()
        applyTextCommand(textarea, { start: start - 1, end: start + 1, text: "", selectionStart: start - 1, selectionEnd: start - 1 })
      }

      return
    }

    if (key === "Home" && !mod && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      const position = smartHome(textarea.value, textarea.selectionStart)

      textarea.setSelectionRange(position, position)
      syncSelection(textarea)

      return
    }

    if (mod || event.altKey || event.isComposing || key.length !== 1) return

    const pairs = new Map([
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
      ['"', '"'],
      ["'", "'"],
      ["`", "`"],
    ])

    const closers = new Set(pairs.values())
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const closing = pairs.get(key)

    if (closing) {
      if (start === end && textarea.value[start] === closing) {
        event.preventDefault()
        textarea.setSelectionRange(start + 1, start + 1)
        syncSelection(textarea)

        return
      }

      event.preventDefault()

      if (start !== end) {
        applyTextCommand(textarea, {
          start,
          end,
          text: key + textarea.value.slice(start, end) + closing,
          selectionStart: start + 1,
          selectionEnd: end + 1,
        })

        return
      }

      insertTextAtCaret(textarea, key + closing)
      textarea.setSelectionRange(start + 1, start + 1)
      syncSelection(textarea)

      return
    }

    if (closers.has(key) && start === end && textarea.value[start] === key) {
      event.preventDefault()
      textarea.setSelectionRange(start + 1, start + 1)
      syncSelection(textarea)
    }
  }

  const handleEditorInput = (event: InputEvent & { currentTarget: HTMLTextAreaElement }) => {
    const textarea = event.currentTarget

    syncSelection(textarea)

    if (folded()) {
      const displayCaret = applyDisplayEdit(textarea.value)

      if (!event.isComposing) requestAnimationFrame(() => textarea.setSelectionRange(displayCaret, displayCaret))

      dispatchGhost({ type: "dismiss" })
      dispatchIntent({ type: "dismiss" })

      return
    }

    edit(textarea.value)
    setAgentDiff(undefined)

    const line = displayLineAt(foldLayout(), textarea.selectionStart)?.number

    if (line) requestAnimationFrame(() => measureLine(line))

    if (event.isComposing || !event.inputType.startsWith("insert")) {
      dispatchGhost({ type: "dismiss" })

      return
    }

    dispatchGhost({ type: "typed" })
    dispatchIntent({ type: "typed" })
  }

  onCleanup(() => {
    if (zoomTimer !== undefined) window.clearTimeout(zoomTimer)

    if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
  })

  const selectionPreview = (source: string, selection: FileSelection) => {
    return previewSelectedLines(source, {
      start: selection.startLine,
      end: selection.endLine,
    })
  }

  const buildPreview = (filePath: string, lines: LineRange) => {
    const source = filePath === path() ? contents() : file.get(filePath)?.content?.content

    if (!source) return undefined

    return selectionPreview(source, selectionFromLines(lines))
  }

  const addCommentToContext = (input: {
    file: string
    selection: LineRange
    comment: string
    preview?: string
    origin?: "review" | "file"
  }) => {
    const selection = selectionFromLines(input.selection)
    const preview = input.preview ?? buildPreview(input.file, input.selection)

    const saved = comment.add({
      file: input.file,
      selection: input.selection,
      comment: input.comment,
    })

    composer.attach({
      type: "file",
      path: input.file,
      selection,
      comment: input.comment,
      commentID: saved.id,
      commentOrigin: input.origin,
      preview,
    })
  }

  const updateCommentInContext = (input: { id: string; file: string; selection: LineRange; comment: string }) => {
    comment.update(input.id, input.comment)
    const preview = input.file === path() ? buildPreview(input.file, input.selection) : undefined
    // The composer keeps a chip's preview unless the update names a new one.
    composer.update(input.id, preview ? { comment: input.comment, preview } : { comment: input.comment })
  }

  const removeCommentFromContext = (input: { id: string; file: string }) => {
    comment.remove(input.id)
    composer.detach(input.id)
  }

  const fileComments = createMemo(() => {
    const p = path()

    if (!p) return []

    return [...comment.list(p)]
  })

  const commentedLines = createMemo(() => fileComments().map((comment) => comment.selection))

  const commentsUi = createLineCommentControllerV2({
    comments: fileComments,
    label: ctx.t("ui.lineComment.submit"),
    draftKey: () => path() ?? props.id,
    mention: {
      items: (query) => file.search(query, { kind: "any" }),
    },
    getSide: selectionSide,
    onSyncSelected: (range) => {
      const p = path()

      if (!p) return
      file.selection.set(p, range)
    },
    onSubmit: ({ comment, selection }) => {
      const p = path()

      if (!p) return
      addCommentToContext({ file: p, selection, comment, origin: "file" })
    },
    onUpdate: ({ id, comment, selection }) => {
      const p = path()

      if (!p) return
      updateCommentInContext({ id, file: p, selection, comment })
    },
    onDelete: (comment) => {
      const p = path()

      if (!p) return
      removeCommentFromContext({ id: comment.id, file: p })
    },
    editSubmitLabel: ctx.t("common.save"),
    renderCommentActions: (_, controls) => (
      <FileCommentMenu
        moreLabel={ctx.t("common.moreOptions")}
        editLabel={ctx.t("common.edit")}
        deleteLabel={ctx.t("common.delete")}
        onEdit={controls.edit}
        onDelete={controls.remove}
      />
    ),
  })

  const previewFind = createPreviewFind({ root: () => state.root, active })

  // Mod+F finds in the shown file, or in its preview.
  makeEventListener(
    window,
    "keydown",
    (event: KeyboardEvent) => {
      if (!active()) return

      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return

      if (event.key.toLowerCase() !== "f") return

      event.preventDefault()
      event.stopPropagation()

      if (canEdit() && editorRef) {
        // Find scrolls to its matches; the stored scroll must not pull the view back.
        scrollSync.interacted()
        openEditorFind()

        return
      }

      if (previewFind.open()) return
      // Find scrolls to its matches; the stored scroll must not pull the view back.
      scrollSync.interacted()
      state.find?.focus()
    },
    { capture: true },
  )

  // A new path, e.g. after the workspace directory changes, drops the comment draft and selection of the old one.
  const moved = createMemo(on(path, () => ({}), { defer: true }))

  createKeyed(moved, () => {
    commentsUi.reset()
    setEditorFind(undefined)
    setGoToLine(undefined)
    setSelection({ start: 0, end: 0 })
  })

  // A comment focused elsewhere, e.g. from its composer chip, opens here once this file shows.
  createKeyed(
    () => {
      const focus = comment.focus.current()
      const p = path()

      if (!focus || !p || focus.file !== p || !active()) return

      const target = fileComments().find((item) => item.id === focus.id)

      return target && { target }
    },
    (focus) => {
      commentsUi.focusComment(focus.target.id, focus.target.selection)
      requestAnimationFrame(() => comment.focus.set(null))
    },
  )

  createKeyed(
    () => {
      const p = path()

      return p ? { session: props.session.key, path: p } : undefined
    },
    (target) =>
      onCleanup(
        shared.reveal.register(target.session, target.path, () => {
          commentsUi.clearPassive()
          scrollSync.reveal()
        }),
      ),
    { equals: (previous, next) => previous?.session === next?.session && previous?.path === next?.path },
  )

  const renderFile = () => (
    <div class="relative overflow-hidden pb-40">
      <Dynamic
        component={fileComponent}
        mode="text"
        file={{
          name: path() ?? "",
          contents: contents(),
          cacheKey: cacheKey(),
        }}
        // Show the whole file, never a virtualized window: the file view must never look truncated.
        virtualize={false}
        enableLineSelection
        enableGutterUtility
        selectedLines={commentsUi.selected() ?? selectedLines()}
        commentedLines={commentedLines()}
        onRendered={scrollSync.requestRestore}
        annotations={commentsUi.annotations()}
        renderAnnotation={commentsUi.renderAnnotation}
        renderGutterUtility={commentsUi.renderGutterUtility}
        onLineSelected={(range: LineRange | null) => {
          commentsUi.onLineSelected(range)
        }}
        onLineSelectionEnd={(range: LineRange | null) => {
          commentsUi.onLineSelectionEnd(range)
        }}
        search={search}
        class="select-text"
        // Media and previews have their own viewers below; the code view only ever shows text.
        media={{ mode: "off" }}
      />
    </div>
  )

  // The code view scrolls in its own container so line state and scroll position persist per tab.
  // It reads the text itself: `Show` tracks its fallback, so passing the content in would rebuild the view, scrolled to
  // the top, each time a reread stores a new content object.
  const codeView = () => (
    <div
      data-scrollable
      class="relative min-h-0 flex-1 overflow-y-auto"
      ref={scrollSync.setViewport}
      onScroll={scrollSync.handleScroll}
      style={{ "padding-bottom": "240px" }}
    >
      {renderFile()}
    </div>
  )

  const languageNames = new Map([
    ["bash", "Shell"],
    ["c", "C"],
    ["cpp", "C++"],
    ["csharp", "C#"],
    ["css", "CSS"],
    ["go", "Go"],
    ["html", "HTML"],
    ["java", "Java"],
    ["javascript", "JavaScript"],
    ["json", "JSON"],
    ["kotlin", "Kotlin"],
    ["markdown", "Markdown"],
    ["php", "PHP"],
    ["python", "Python"],
    ["ruby", "Ruby"],
    ["rust", "Rust"],
    ["scss", "SCSS"],
    ["sql", "SQL"],
    ["swift", "Swift"],
    ["toml", "TOML"],
    ["typescript", "TypeScript"],
    ["xml", "XML"],
    ["yaml", "YAML"],
  ])

  const breadcrumbParts = () => (path() ?? "").split("/").filter(Boolean)
  const displayLanguage = () => languageNames.get(language()) ?? ctx.t("view.language.plain")
  const wrapLabel = () => (softWrap() ? ctx.t("view.status.wordWrapOn") : ctx.t("view.status.wordWrapOff"))

  const editorView = () => (
    <div
      class="file-editor-root relative size-full min-h-0 flex flex-col overflow-hidden"
      style={{
        "--editor-font-size": `${fontSize()}px`,
        "--editor-line-height": `${lineHeight()}px`,
      }}
    >
      <div class="file-editor-breadcrumb flex h-8 shrink-0 items-center gap-1 px-3">
        <Show
          when={goToLine() !== undefined}
          fallback={
            <>
              <div class="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-12-regular" title={path()}>
                <For each={breadcrumbParts()}>
                  {(part, index) => (
                    <>
                      <Show when={index() > 0}>
                        <span class="shrink-0 text-v2-text-text-faint">/</span>
                      </Show>
                      <span
                        class="truncate"
                        classList={{
                          "text-v2-text-text-muted": index() < breadcrumbParts().length - 1,
                          "text-v2-text-text-base font-medium": index() === breadcrumbParts().length - 1,
                        }}
                      >
                        {part}
                      </span>
                    </>
                  )}
                </For>
              </div>
              <Tooltip class="flex" placement="bottom" value={ctx.t("view.find")}>
                <IconButton
                  variant="ghost-muted"
                  size="normal"
                  aria-label={ctx.t("view.find")}
                  onClick={openEditorFind}
                  icon={<Icon name="magnifying-glass" />}
                />
              </Tooltip>
            </>
          }
        >
          <input
            ref={(element) => (goToInput = element)}
            class="min-w-0 flex-1 bg-transparent text-12-regular text-v2-text-text-base outline-none placeholder:text-v2-text-text-faint"
            placeholder={ctx.t("view.goToLine.placeholder")}
            aria-label={ctx.t("view.goToLine")}
            value={goToLine() ?? ""}
            onInput={(event) => setGoToLine(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                event.stopPropagation()
                commitGoToLine()
              } else if (event.key === "Escape") {
                event.preventDefault()
                event.stopPropagation()
                closeGoToLine()
              }
            }}
            onBlur={() => setGoToLine(undefined)}
          />
        </Show>
      </div>
      <Show when={ctx.stores.editor.value.intentCoding}>
        <div class="file-intent-bar flex shrink-0 items-center gap-2 border-b border-v2-border-border-subtle bg-v2-background-bg-base px-3 py-1.5">
          <span class="text-12-medium text-v2-text-text-muted">{ctx.t("settings.editor.intentCoding.title")}</span>
          <input
            class="min-w-0 flex-1 bg-transparent text-12-regular outline-none"
            placeholder={ctx.t("settings.editor.intentCoding.placeholder")}
            value={intentInput()}
            onInput={(event) => setIntentInput(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                sendIntentChat()
              }
            }}
          />
          <Show when={intent().status === "answering"}>
            <span class="text-12-regular text-v2-text-text-muted">
              {ctx.t("settings.editor.intentCoding.thinking")}
            </span>
          </Show>
          <button
            class="shrink-0 rounded bg-v2-background-bg-hover px-2 py-0.5 text-12-medium text-v2-text-text-base"
            onClick={sendIntentChat}
          >
            {ctx.t("settings.editor.intentCoding.send")}
          </button>
        </div>
      </Show>
      <div class="relative min-h-0 flex-1 overflow-hidden" onWheel={handleEditorWheel}>
        <div class="file-editor-code pointer-events-none absolute inset-y-0 right-0 z-0 overflow-hidden">
          <Show when={activeLine()}>
            {(number) => (
              <div
                class="file-editor-active-band absolute left-0 right-0"
                style={{
                  top: `${(lineTops().get(number()) ?? EDITOR_PADDING_TOP) - scrollY()}px`,
                  height: `${lineHeights[number()] ?? lineHeight()}px`,
                }}
              />
            )}
          </Show>
          <For each={addedBands()}>
            {(number) => (
              <div
                class="file-agent-change-line file-agent-change-added absolute left-0 right-0"
                style={{
                  top: `${(lineTops().get(number) ?? EDITOR_PADDING_TOP) - scrollY()}px`,
                  height: `${lineHeights[number] ?? lineHeight()}px`,
                }}
              />
            )}
          </For>
          <For each={removedBands()}>
            {(number) => (
              <div
                class="file-agent-change-removed file-agent-change-removed-band absolute left-0 right-0"
                style={{
                  top: `${(lineTops().get(number) ?? EDITOR_PADDING_TOP) - scrollY()}px`,
                  height: `${lineHeights[number] ?? lineHeight()}px`,
                }}
              />
            )}
          </For>
        </div>
        <div class="file-editor-gutter absolute inset-y-0 left-0 z-10 overflow-hidden">
          <div style={{ transform: `translateY(${EDITOR_PADDING_TOP - scrollY()}px)` }}>
            <For each={visibleNumbers()}>
              {(number) => {
                const endLine = () => foldMap().get(number - 1)
                const isFoldable = () => endLine() !== undefined
                const isCollapsed = () => !!collapsed[number - 1]

                return (
                  <div
                    class="file-editor-gutter-row"
                    classList={{ "file-editor-gutter-row-active": activeLine() === number }}
                    style={{ height: `${lineHeights[number] ?? lineHeight()}px` }}
                  >
                    <Show when={agentDiff()?.addedLines.has(number)}>
                      <span class="file-editor-gutter-marker file-editor-gutter-marker-add" />
                    </Show>
                    <Show when={agentDiff()?.removedLines.has(number)}>
                      <span class="file-editor-gutter-marker file-editor-gutter-marker-remove" />
                    </Show>
                    <span class="file-editor-line-number min-w-0 flex-1 select-none pr-1 text-right">{number}</span>
                    <div class="flex w-[18px] shrink-0 items-start justify-center">
                      <Show when={isFoldable()}>
                        <button
                          type="button"
                          class="file-editor-fold"
                          title={
                            isCollapsed()
                              ? ctx.t("view.unfold", { from: number, to: endLine()! + 1 })
                              : ctx.t("view.fold", { from: number, to: endLine()! + 1 })
                          }
                          aria-label={
                            isCollapsed()
                              ? ctx.t("view.unfold", { from: number, to: endLine()! + 1 })
                              : ctx.t("view.fold", { from: number, to: endLine()! + 1 })
                          }
                          onClick={() => toggleCollapse(number - 1)}
                        >
                          {isCollapsed() ? "▶" : "▼"}
                        </button>
                      </Show>
                    </div>
                  </div>
                )
              }}
            </For>
          </div>
        </div>
        <div
          class="file-editor-overlay file-editor-text file-editor-code absolute inset-y-0 right-0 z-[1] overflow-hidden"
          data-wrap={softWrap() ? "true" : "false"}
          aria-hidden="true"
        >
          <div ref={codeRef} class="file-editor-lines" style={{ transform: `translate(${-scrollX()}px, ${-scrollY()}px)` }}>
            <For each={visibleNumbers()}>
              {(number) => {
                const segments = createMemo(() => {
                  const index = rowIndex().get(number)

                  if (index === undefined) return []

                  return segmentsForLine(foldLayout().lines[index], index)
                })

                return (
                  <div class="file-editor-line" data-editor-line={number}>
                    <For each={guideColumnsFor(number)}>
                      {(column) => (
                        <span class="file-editor-indent-guide" style={{ left: `${column}ch` }} />
                      )}
                    </For>
                    <For each={segments()}>
                      {(segment) => (
                        <Show when={segment.ghost} fallback={
                          <span classList={{ "file-editor-bracket-match": segment.match }} style={segment.style}>
                            {segment.text}
                          </span>
                        }>
                          <span class="file-ghost-text">{segment.text}</span>
                        </Show>
                      )}
                    </For>
                  </div>
                )
              }}
            </For>
          </div>
        </div>
        <textarea
          ref={(element) => {
            editorRef = element

            const next = foldLayout().text

            if (element.value !== next) element.value = next
          }}
          data-scrollable
          data-wrap={softWrap() ? "true" : "false"}
          onKeyDown={handleEditorKeyDown}
          onKeyUp={(event) => {
            syncSelection(event.currentTarget)
            const state = ghost()

            if (state.status === "ready" && event.currentTarget.selectionStart !== state.offset)
              dispatchGhost({ type: "dismiss" })
          }}
          onInput={handleEditorInput}
          onScroll={handleEditorScroll}
          onSelect={(event) => {
            syncSelection(event.currentTarget)
            const state = ghost()

            if (state.status === "ready" && event.currentTarget.selectionStart !== state.offset)
              dispatchGhost({ type: "dismiss" })
          }}
          onMouseUp={(event) => syncSelection(event.currentTarget)}
          onBlur={() => {
            dispatchGhost({ type: "dismiss" })
            dispatchIntent({ type: "dismiss" })
          }}
          wrap={softWrap() ? "soft" : "off"}
          spellcheck={false}
          aria-label={ctx.t("common.edit")}
          class="file-editor-textarea file-editor-text file-editor-code absolute inset-y-0 right-0 z-[2] resize-none overflow-auto bg-transparent outline-none"
        />
        <Show when={!codingActivity()}>
          <div class="file-agent-hunk-actions-layer file-editor-code pointer-events-none absolute inset-y-0 right-0 z-20 overflow-hidden">
            <For each={hunkActions()}>
              {(action) => (
                <div
                  class="file-agent-hunk-actions pointer-events-auto absolute flex items-center gap-0.5"
                  style={{
                    top: `${(lineTops().get(action.line) ?? EDITOR_PADDING_TOP) - scrollY() + 1}px`,
                    right: "10px",
                    height: `${lineHeight() - 2}px`,
                  }}
                >
                  <button
                    type="button"
                    class="file-agent-hunk-action file-agent-hunk-accept flex items-center justify-center rounded text-11-medium"
                    title={ctx.t("view.agentChange.accept")}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void reviewOneHunk(action.hunk, "accept")}
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    class="file-agent-hunk-action file-agent-hunk-reject flex items-center justify-center rounded text-11-medium"
                    title={ctx.t("view.agentChange.reject")}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void reviewOneHunk(action.hunk, "reject")}
                  >
                    ✕
                  </button>
                </div>
              )}
            </For>
          </div>
        </Show>
        <Show when={agentDiff()}>
          <div class="file-editor-code pointer-events-none absolute inset-y-0 right-0 z-20 overflow-hidden">
            <For each={removedRuns()}>
              {(run) => (
                <span
                  class="pointer-events-auto absolute select-none rounded px-1 text-11-medium"
                  title={run.lines.join("\n")}
                  style={{
                    top: `${(lineTops().get(run.line) ?? EDITOR_PADDING_TOP) - scrollY()}px`,
                    right: "10px",
                    height: `${lineHeight()}px`,
                    "line-height": `${lineHeight()}px`,
                    color: "var(--v2-state-fg-danger)",
                    background: "color-mix(in srgb, var(--v2-state-fg-danger) 14%, var(--v2-background-bg-base))",
                  }}
                >
                  −{Math.max(1, run.lines.length)}
                </span>
              )}
            </For>
          </div>
        </Show>
        <Show when={ghostError()}>
          {(message) => (
            <div
              class="file-editor-code pointer-events-none absolute bottom-2 right-4 z-30 text-12-regular"
              style={{ color: "var(--v2-text-text-faint)" }}
            >
              {ctx.t("view.ghostFailed", { message: message() })}
            </div>
          )}
        </Show>
        <Show when={intentError()}>
          {(message) => (
            <div
              class="file-editor-code pointer-events-none absolute bottom-8 right-4 z-30 text-12-regular"
              style={{ color: "var(--v2-text-text-faint)" }}
            >
              {ctx.t("view.intentFailed", { message: message() })}
            </div>
          )}
        </Show>
        <Show when={zoomNotice()} keyed>
          {(size) => (
            <div class="file-editor-zoom-notice pointer-events-none absolute right-4 top-3 z-30 rounded border border-v2-border-border-subtle bg-v2-background-bg-elevated px-2 py-1 text-12-medium text-v2-text-text-muted shadow-sm">
              {ctx.t("view.zoom", { percent: Math.round((size / EDITOR_FONT_SIZE) * 100) })}
            </div>
          )}
        </Show>
        <Show when={intentCodingSuggestion(intent())}>
          {(suggestion) => {
            const state = intent()
            const blocks = state.status === "ready" ? intentCodingBlocks(state) : []
            const attempt = state.status === "ready" ? state.attempt : -1

            return (
              <div
                class="file-intent-suggestion pointer-events-auto absolute right-4 top-12 z-30 max-w-sm rounded border border-v2-border-border-subtle bg-v2-background-bg-elevated p-3 text-12-regular opacity-80"
                style={{ color: "var(--v2-text-text-base)" }}
              >
                <Show when={suggestion().explanation}>
                  <div class="mb-1 text-v2-text-text-muted">{suggestion().explanation}</div>
                </Show>
                <div class="flex flex-col gap-1">
                  <For each={blocks}>
                    {(block, index) => (
                      <div class="flex items-start gap-2">
                        <pre class="min-w-0 flex-1 font-mono text-12-regular whitespace-pre-wrap">{block}</pre>
                        <button
                          type="button"
                          class="shrink-0 self-center rounded p-0.5 text-12-regular text-v2-text-text-muted hover:bg-v2-background-bg-hover"
                          onClick={() => dispatchIntent({ type: "block.reject", attempt, index: index() })}
                        >
                          ✕
                        </button>
                        <button
                          type="button"
                          class="shrink-0 self-center rounded p-0.5 text-12-regular text-v2-text-text-muted hover:bg-v2-background-bg-hover"
                          onClick={() => editorRef && acceptIntent(editorRef, block, index())}
                        >
                          ✓
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            )
          }}
        </Show>
      </div>
      <div class="file-editor-status flex h-6 shrink-0 items-center gap-3 px-3 text-12-regular text-v2-text-text-muted">
        <span class="tabular-nums">
          {ctx.t("view.status.position", { line: caret().line, column: caret().column })}
        </span>
        <span>{displayLanguage()}</span>
        <span>{ctx.t("view.status.indentation")}</span>
        <span classList={{ "text-v2-text-text-base": dirty() }}>
          {dirty() ? ctx.t("view.status.dirty") : ctx.t("view.status.saved")}
        </span>
        <div class="flex-1" />
        <button
          type="button"
          class="rounded px-1 hover:bg-v2-background-bg-hover"
          classList={{ "text-v2-text-text-base": softWrap() }}
          title={wrapLabel()}
          aria-pressed={softWrap()}
          onClick={toggleWordWrap}
        >
          {ctx.t("view.status.wordWrap")}
        </button>
      </div>
      <Show when={editorFind()}>
        {(find) => (
          <FileSearchBar
            pos={find().pos}
            query={find().query}
            index={find().index}
            count={find().matches.length}
            setInput={(element) => (findInput = element)}
            onInput={(value) => updateEditorFind(value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                closeEditorFind()
              } else if (event.key === "Enter") {
                event.preventDefault()
                stepEditorFind(event.shiftKey ? -1 : 1)
              }
            }}
            onClose={closeEditorFind}
            onPrev={() => stepEditorFind(-1)}
            onNext={() => stepEditorFind(1)}
          />
        )}
      </Show>
    </div>
  )

  return (
    <div
      ref={(el) => (state.root = el)}
      class="relative h-full min-h-0 flex flex-col"
      classList={{ "mt-3": !artifact() }}
    >
      <PreviewFindBar find={previewFind} />
      <Switch>
        <Match when={current()?.loaded ? current()?.content : undefined}>
          {(value) => (
            <Show
              when={artifact()}
              fallback={
                <Show when={canEdit()} fallback={codeView()}>
                  {editorView()}
                </Show>
              }
            >
              <ArtifactView
                session={props.session}
                screen={props.screen}
                path={path() ?? ""}
                content={value()}
                cacheKey={cacheKey()}
                source={codeView()}
              />
            </Show>
          )}
        </Match>
        <Match when={current()?.loading}>
          <div class="px-6 py-4 text-text-weak">{ctx.t("common.loading")}…</div>
        </Match>
        <Match when={current()?.notFound ? current()?.name : undefined}>
          {(name) => <div class="px-6 py-4 text-text-weak">{ctx.t("tab.notFound", { name: name() })}</div>}
        </Match>
        <Match when={current()?.error}>{(err) => <div class="px-6 py-4 text-text-weak">{err()}</div>}</Match>
      </Switch>
    </div>
  )
}
