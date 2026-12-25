import { Show, type JSX } from "solid-js"
import { FileIcon } from "@opencode/ui/file-icon"
import { getFilename } from "@opencode/util/path"

/** A file tab's trigger content. The selected tab's icon colour comes from the tab CSS. */
export function FileVisual(props: {
  path: string
  parent?: string
  temporary?: boolean
  notFound?: boolean
  dirty?: boolean
  dirtyLabel?: string
}): JSX.Element {
  return (
    <div class="flex items-center gap-x-2 min-w-0">
      <span class="relative inline-flex size-4 shrink-0">
        <FileIcon node={{ path: props.path, type: "file" }} class="absolute inset-0 size-4 tab-fileicon-color" />
        <FileIcon node={{ path: props.path, type: "file" }} mono class="absolute inset-0 size-4 tab-fileicon-mono" />
      </span>
      <span
        class="font-sans font-medium leading-[calc(var(--font-size-base)*1.5)] tracking-normal truncate"
        classList={{ italic: props.temporary, "line-through": props.notFound }}
        data-file-not-found={props.notFound ? "" : undefined}
        title={props.path}
      >
        <Show when={props.parent}>
          {(parent) => <span class="font-normal text-v2-text-text-faint">{parent()}/</span>}
        </Show>
        {getFilename(props.path)}
      </span>
      <Show when={props.dirty}>
        <span
          role="img"
          aria-label={props.dirtyLabel}
          title={props.dirtyLabel}
          class="size-1.5 shrink-0 rounded-full bg-v2-text-text-accent"
        />
      </Show>
    </div>
  )
}
