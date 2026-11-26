import { createEffect, createMemo, For, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { TextAttributes } from "@opentui/core"
import { Keymap } from "../../../context/keymap"
import { useTheme } from "../../../context/theme"
import { DialogMusic } from "../../../component/dialog-music"
import { useDialog } from "../../../ui/dialog"
import { musicPlayer } from "../../../music/player"
import { useComposerTab } from "./context"

function duration(seconds: number | undefined) {
  if (!seconds || seconds <= 0) return ""
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
}

export function MusicTab() {
  const composer = useComposerTab()
  const theme = useTheme()
  const dialog = useDialog()
  const shortcuts = Keymap.useShortcuts()
  const player = musicPlayer
  const [store, setStore] = createStore({ selected: 0 })

  const playing = () => player.state.playback.status === "playing" || player.state.playback.status === "loading"
  const selectedTrack = createMemo(() => player.state.tracks[store.selected])
  const currentTrack = createMemo(() => player.state.tracks.find((track) => track.id === player.state.current))

  createEffect(() => {
    const total = player.state.tracks.length
    if (total > 0 && store.selected >= total) setStore("selected", total - 1)
  })

  onMount(() => {
    const cleanup = composer.register({
      id: "music",
      label: "Music",
      hints: () => [
        { label: playing() ? "stop" : "play", shortcut: shortcuts.get("music.toggle") ?? "" },
        { label: "next", shortcut: shortcuts.get("music.next") ?? "" },
        { label: "play track", shortcut: "return" },
        { label: "browse all", shortcut: "b" },
      ],
    })
    onCleanup(cleanup)
  })

  const select = (delta: number) => {
    const total = player.state.tracks.length
    if (total === 0) return
    setStore("selected", (index) => (index + delta + total) % total)
  }

  const playSelected = () => {
    const track = selectedTrack()
    if (!track) return
    if (track.id === player.state.current && playing()) {
      player.stop()
      return
    }
    void player.play(track)
  }

  Keymap.createLayer(() => ({
    mode: "composer",
    enabled: () => composer.active("music"),
    priority: 1,
    commands: [
      { id: "music.toggle", title: "Play or stop music", group: "Composer", run: () => void player.toggle() },
      { id: "music.next", title: "Next track", group: "Composer", run: () => player.next() },
      { id: "music.previous", title: "Previous track", group: "Composer", run: () => player.previous() },
      {
        id: "music.volume_down",
        title: "Volume down",
        group: "Composer",
        run: () => player.setVolume(player.state.volume - player.volumeStep),
      },
      {
        id: "music.volume_up",
        title: "Volume up",
        group: "Composer",
        run: () => player.setVolume(player.state.volume + player.volumeStep),
      },
      { id: "music.reload", title: "Reload library", group: "Composer", run: () => void player.load(true) },
      { bind: "up", title: "Previous track in list", group: "Composer", run: () => select(-1) },
      { bind: "down", title: "Next track in list", group: "Composer", run: () => select(1) },
      { bind: "return", title: "Play selected track", group: "Composer", run: playSelected },
      { bind: "b", title: "Browse all tracks", group: "Composer", run: () => dialog.replace(() => <DialogMusic />) },
    ],
  }))

  return (
    <Show when={composer.active("music")}>
      <box flexDirection="column" gap={1} paddingLeft={1} flexShrink={0}>
        <box flexDirection="row" gap={2} alignItems="center">
          <text fg={playing() ? theme.text.feedback.success.base : theme.text.muted} attributes={TextAttributes.BOLD}>
            {playing() ? "♪" : "■"}
          </text>
          <text fg={theme.text.base} attributes={TextAttributes.BOLD}>
            {currentTrack()?.title ?? "No track selected"}
          </text>
          <Show when={currentTrack()}>
            <text fg={theme.text.muted} attributes={TextAttributes.DIM}>
              {currentTrack()?.artist}
            </text>
          </Show>
          <text fg={theme.text.muted}>·</text>
          <text fg={theme.text.muted} attributes={TextAttributes.DIM}>
            {"█".repeat(Math.round(player.state.volume / 12.5)) +
              "░".repeat(8 - Math.round(player.state.volume / 12.5))}
          </text>
          <text fg={theme.text.muted}>{`${player.state.volume}%`}</text>
        </box>
        <box flexDirection="row" gap={2}>
          <text fg={theme.text.action.secondary.base} onMouseUp={() => void player.toggle()}>
            [{playing() ? "stop" : "play"}]
          </text>
          <text fg={theme.text.base} onMouseUp={() => player.previous()}>
            [previous]
          </text>
          <text fg={theme.text.base} onMouseUp={() => player.next()}>
            [next]
          </text>
          <text fg={theme.text.base} onMouseUp={() => player.setVolume(player.state.volume - player.volumeStep)}>
            [vol −]
          </text>
          <text fg={theme.text.base} onMouseUp={() => player.setVolume(player.state.volume + player.volumeStep)}>
            [vol +]
          </text>
          <text fg={theme.text.base} onMouseUp={() => void player.load(true)}>
            [reload]
          </text>
          <text fg={theme.text.action.secondary.base} onMouseUp={() => dialog.replace(() => <DialogMusic />)}>
            [browse]
          </text>
        </box>
        <Show
          when={player.state.tracks.length > 0}
          fallback={<text fg={theme.text.muted}>No tracks available</text>}
        >
          <scrollbox scrollbarOptions={{ visible: false }} maxHeight={5}>
            <For each={player.state.tracks}>
              {(track, index) => {
                const selected = createMemo(() => index() === store.selected)
                const current = createMemo(() => track.id === player.state.current)
                return (
                  <box
                    flexDirection="row"
                    gap={1}
                    paddingLeft={1}
                    backgroundColor={selected() ? theme.background.raised.base : undefined}
                    onMouseUp={() => setStore("selected", index())}
                  >
                    <text
                      fg={
                        current() && playing()
                          ? theme.text.feedback.success.base
                          : selected()
                            ? theme.text.action.secondary.base
                            : theme.text.muted
                      }
                      attributes={selected() ? TextAttributes.BOLD : undefined}
                    >
                      {current() && playing() ? "♪" : selected() ? "›" : " "}
                    </text>
                    <text fg={selected() ? theme.text.base : theme.text.muted}>{track.title}</text>
                    <text fg={theme.text.muted}>{duration(track.duration)}</text>
                  </box>
                )
              }}
            </For>
          </scrollbox>
        </Show>
      </box>
    </Show>
  )
}
