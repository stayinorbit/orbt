import { Option, Schema } from "effect"
import { For, Show } from "solid-js"
import type { PermissionRequest } from "@opencode/client/promise"
import { FileDiff } from "@opencode/schema/file-diff"
import { Button } from "@opencode/ui/button"
import { DockPrompt } from "@opencode/session-ui/dock-prompt"
import { Icon } from "@opencode/ui/icon"
import { useLanguage } from "@/runtime/i18n/language"

const decodeToolInput = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown))

const isString = Schema.is(Schema.String)

export function SessionPermissionDock(props: {
  request: PermissionRequest
  responding: boolean
  onDecide: (response: "once" | "always" | "reject") => void
}) {
  const language = useLanguage()

  const toolDescription = () => {
    const key = `settings.permissions.tool.${props.request.action}.description`
    // SAFETY: an action without a curated description returns the key itself, which the check below detects.
    const value = language.t(key as Parameters<typeof language.t>[0])

    if (value === key) return ""

    return value
  }

  const input = () =>
    Option.match(decodeToolInput(props.request.metadata?.input), {
      onNone: () => [],
      onSome: (value) =>
        Object.entries(value).map(([key, item]) => `${key}: ${isString(item) ? item : JSON.stringify(item)}`),
    })

  const edits = () => (props.request.action === "edit" ? editDiffs(props.request) : [])

  return (
    <DockPrompt
      kind="permission"
      header={
        <div data-slot="permission-row" data-variant="header">
          <span data-slot="permission-icon">
            <Icon name="warning" size="normal" />
          </span>
          <div data-slot="permission-header-title">{language.t("notification.permission.title")}</div>
        </div>
      }
      footer={
        <>
          <div />
          <div data-slot="permission-footer-actions">
            <Button variant="ghost" size="normal" onClick={() => props.onDecide("reject")} disabled={props.responding}>
              {language.t("ui.permission.deny")}
            </Button>
            <Button
              variant="neutral"
              size="normal"
              onClick={() => props.onDecide("always")}
              disabled={props.responding}
            >
              {language.t("ui.permission.allowAlways")}
            </Button>
            <Button variant="submit" size="normal" onClick={() => props.onDecide("once")} disabled={props.responding}>
              {language.t("ui.permission.allowOnce")}
            </Button>
          </div>
        </>
      }
    >
      <div data-slot="permission-row">
        <span data-slot="permission-spacer" aria-hidden="true" />
        <Show when={toolDescription()} fallback={<code data-slot="permission-action">{props.request.action}</code>}>
          <div data-slot="permission-hint">{toolDescription()}</div>
        </Show>
      </div>

      <Show when={props.request.message}>
        {(message) => (
          <div data-slot="permission-row">
            <span data-slot="permission-spacer" aria-hidden="true" />
            <div data-slot="permission-hint">{message()}</div>
          </div>
        )}
      </Show>

      <Show when={input().length > 0}>
        <div data-slot="permission-row">
          <span data-slot="permission-spacer" aria-hidden="true" />
          {/* Scrolls rather than truncates: the user approves these arguments, so all of them must be reachable */}
          <div data-slot="permission-input" data-scrollable>
            <For each={input()}>{(line) => <code class="text-text-weak break-all">{line}</code>}</For>
          </div>
        </div>
      </Show>

      <Show when={props.request.resources.length > 0}>
        <div data-slot="permission-row">
          <span data-slot="permission-spacer" aria-hidden="true" />
          <div data-slot="permission-patterns">
            <For each={props.request.resources}>
              {(pattern) => <code class="text-text-base break-all">{pattern}</code>}
            </For>
          </div>
        </div>
      </Show>

      <Show when={edits().length > 0}>
        <For each={edits()}>
          {(diff) => (
            <div data-slot="permission-row" data-variant="diff">
              <span data-slot="permission-spacer" aria-hidden="true" />
              <div data-slot="permission-diff">
                <div class="flex w-full items-center gap-2 pb-1">
                  <span class="truncate font-[530] text-text-base">{diff.file}</span>
                  <span style={{ color: "var(--v2-state-fg-success, #2f9e44)" }}>+{diff.additions ?? 0}</span>
                  <span style={{ color: "var(--v2-state-fg-danger, #e03131)" }}>−{diff.deletions ?? 0}</span>
                </div>
                <pre data-scrollable class="m-0 max-h-60 overflow-auto whitespace-pre rounded-md bg-v2-background-bg-hover p-2 font-mono text-11-regular text-v2-text-text-base">
                  <For each={(diff.patch ?? "").split("\n")}>
                    {(line) => (
                      <div
                        style={{
                          color: line.startsWith("+")
                            ? "var(--v2-state-fg-success, #2f9e44)"
                            : line.startsWith("-")
                              ? "var(--v2-state-fg-danger, #e03131)"
                              : line.startsWith("@@")
                                ? "var(--v2-text-text-muted)"
                                : undefined,
                        }}
                      >
                        {line}
                      </div>
                    )}
                  </For>
                </pre>
              </div>
            </div>
          )}
        </For>
      </Show>
    </DockPrompt>
  )
}

/** The edit diffs a `FileWrite` ask carries in its permission metadata; the tool has not written yet. */
const decodeEditDiffs = Schema.decodeUnknownOption(Schema.Struct({ files: Schema.optional(Schema.Array(FileDiff.Info)) }))

const editDiffs = (request: PermissionRequest) =>
  Option.match(decodeEditDiffs(request.metadata), {
    onNone: () => [],
    onSome: (metadata) => metadata.files ?? [],
  })
