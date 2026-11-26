# Orbt Desktop UX Overhaul

Status: planned. Branch `ux-ui-overhaul`. Issue 7 (dotfiles) shipped in `877c779abd`.

The desktop app currently reads as *a chat app that sometimes shows files*. The goal of this
overhaul is to make it read as *an IDE that has an AI assistant*. Everything below builds on
existing machinery (layout store side regions, gui-plugins file plugin, pierre tree, artifact
viewer); nothing here introduces a parallel system or a new runtime dependency.

## Audit findings

| # | Issue | Where it lives today | Root cause |
|---|-------|----------------------|------------|
| 1 | File tree is a closeable right-hand tab | `gui-plugins/src/file/renderer.tsx`, `shell/state/layout.tsx` | The tree is a panel plugin, so it competes with review/artifacts for the right region |
| 2 | Open Folder is hidden | `shell/titlebar/titlebar.tsx` (`project.openFolder`, `mod+o`) | Command exists but has no visible entry point |
| 3 | Tree roots at HOME instead of the project | `file/tree-model.ts`, `file/renderer.tsx` | No root is selected when no project is active |
| 4 | No standalone editing | `file/view.tsx` | Clicking a file attaches it to the composer instead of opening the viewer |
| 5 | Clicking a file means "add AI context" | `file/renderer.tsx`, `file/pierre-tree.tsx` | The only click action is `onFileClick` → prompt context |
| 6 | No syntax highlighting in the editor | `file/view.tsx` (plain `<textarea>`) | Editing surface was never upgraded |
| 7 | Dotfiles clutter the tree | `file/tree-model.ts` | Fixed: basename starting with `.` is skipped |
| 8 | No file-type icons | `file/pierre-tree.tsx` | No longer reproducible: the tree mounts pierre's complete icon set (`icons: { set: "complete" }`) |
| 9 | Review toggle has no tooltip | `app/src/session/header/session-header-actions.tsx` | No longer reproducible: the toggle is already wrapped in `Tooltip` with its label and keybind |
| 10 | Session tabs are all named "Session" | `shell/tabs/*`, `shell/titlebar/titlebar.tsx` | Draft tabs never derive a title |
| 11 | The `○` status dot and cost are unexplained | `app/src/session/header/session-working-indicator.tsx`, composer footer | No labels or tooltips |
| 12 | "New tab" is ambiguous | `app/src/runtime/i18n/en.ts`, titlebar | The action creates an empty editor tab, not a chat session |
| 13 | Rate-limit errors render inline in the transcript | `app/src/session/composer/free-limit-panel.tsx`, `go-limit-tray.tsx` | No dismissible surface for transport-level failures |
| 14 | Save prompt appears at the wrong moment | `file/view.tsx` `stopEditing` | Prompt fires on every escape/close path instead of only when a dirty file is actually abandoned |

## Phase 1 — cheap clarity — shipped

1. **File-type icons** — already satisfied by `icons: { set: "complete" }` in
   `pierre-tree.tsx`; no code needed.

2. **Status dot tooltip** — the sidebar session row's status dot and activity ring now carry a
   `Tooltip` with the session state (`sidebar.inbox.status.*`), so `○`/`●` is never unexplained.
   File: `shell/titlebar/inbox.tsx`. Shipped.

3. **No more save dialog at the wrong moment** — `stopEditing` no longer calls
   `window.confirm`. Closing the editor keeps the stored draft, which is restored on the next
   edit and cleared on save, so Escape and Close are both lossless and never modal. The button
   now reads "Close" instead of "Cancel", and the dirty badge and edit affordance use i18n
   (`view.unsaved`, `common.edit`). File: `file/view.tsx`. Shipped.

4. **"New tab" copy** — dropped. Those placeholders are generic side-pane tabs (browser,
   terminal, files), not file tabs, and `side-panels.spec.ts` asserts the exact name. Renaming
   them to "New file" would be wrong.

5. **Rate-limit banner** — dropped for Phase 1: `SessionFreeLimitPanel` already replaces the
   composer instead of rendering inside the transcript. Moving the generic timeline error row
   is a session-ui change, not a cheap clarity fix.

## Phase 2 — the tree becomes the project — shipped

6. **Open Folder is prominent** — shipped in both places: the file panel's empty state has a
   labelled button, and the tree header now carries a folder icon button with a tooltip. Both
   run `project.openFolder` through `ctx.commands.run`, the same command as `mod+o`, the File
   menu and the titlebar control. Files: `file/browser.tsx`, `file/i18n/en.ts`.

7. **Tree root** — no change needed. The live tree is already rooted at `screen.file.root`,
   which is the session's project or worktree directory. HOME only appears when the *session*
   runs in HOME, which is a new-session default-directory question, not tree code. Tracked
   separately if we want new drafts to default to the last project.

8. **Meaningful draft tab titles** — shipped: an untitled draft now labels itself with its
   folder name (`displayName({ worktree: directory })`) in the vertical tab strip, the tab
   preview, and the window title, so two drafts are distinguishable before the first prompt.
   Files: `shell/titlebar/tab-nav.tsx`, `shell/titlebar/titlebar.tsx`.

## Phase 3 — IDE layout (target: 2–4 weeks, behind a flag)

9. **File tree in a persistent left rail** — *shipped behind the `ideLayout` experiment* (Settings > Experimental > IDE layout, default off). The side region flips to the start side of the session row via `screen.tsx` (`order-first`, ResizeHandle `edge="start"`), the file plugin mounts its panel on the side region controlled by the flag, and `screen-layout.ts` mirrors `side` widths for `left`. Wide screens only; narrow screens keep the current drawer. Files: `shell/state/screen-layout.ts`, `shell/session/screen.tsx`, `gui-plugins/src/file/renderer.tsx`, `settings/model.tsx`, `settings/experimental/experimental.tsx`, `runtime/i18n/en.ts`. Effort: L. Risk: high — default off so existing right-panel behaviour is unchanged.

10. **Standalone editor mode** — clicking a file opens the viewer; adding to AI context moves
    to an explicit action (drag, `mod+click`, or the existing "add to chat" affordance).
    Files: `file/renderer.tsx`, `file/pierre-tree.tsx`, `file/view.tsx`. Effort: L. Risk: high.

11. **Syntax highlighting while editing** — replace the bare `<textarea>` with a highlighted
    overlay or route to the existing editor surface; no new dependency.
    Files: `file/view.tsx`. Effort: M–L.

## Acceptance

- Phase 1: `bun run typecheck` in `packages/gui-plugins` and `packages/app`; targeted
  `bun test` for `tree-model`, `pierre-tree-machine`, `desktop-menu`; `bunx playwright test
  e2e/regression/review.spec.ts` from `packages/app` stays green.
- Phase 2: add an e2e case per item in `packages/app/e2e/regression/review.spec.ts` or a new
  `file-tree.spec.ts`.
- Phase 3: the flag defaults off and the existing right-panel behaviour is unchanged when it
  is off; the suite runs both ways.

## Notes

- Do not move the file tree without moving `Layout.side.occupied`'s callers; the auto-reveal
  logic in `file/renderer.tsx` depends on the right region being free.
- Keyboard: `Ctrl+Shift+E` stays the tree toggle in every phase.
- Every visual change must work with the theme tokens in `AGENTS.md`; no raw hues.
