import { createMemo, Show } from "solid-js"
import { DIALOG_LIST_INSET, useDialog } from "../ui/dialog"
import { DialogSelect, type DialogSelectOption } from "../ui/dialog-select"
import { useTheme } from "../context/theme"
import { musicPlayer, type MusicTrack } from "../music/player"

function duration(seconds: number | undefined) {
  if (!seconds || seconds <= 0) return ""
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
}

function genre(track: MusicTrack) {
  if (!track.genre) return "Tracks"
  return track.genre.charAt(0).toUpperCase() + track.genre.slice(1)
}

/** The terminal music player: streams Orbt Hub tracks without leaving the TUI. */
export function DialogMusic() {
  const dialog = useDialog()
  const theme = useTheme().surface("dialog")
  const player = musicPlayer

  dialog.setSize("large")

  const playing = () =>
    player.state.playback.status === "playing" || player.state.playback.status === "loading"

  const options = createMemo<DialogSelectOption<string>[]>(() =>
    player.state.tracks.map((track) => {
      const current = player.state.current === track.id
      const playback = player.state.playback
      const state =
        current && playback.status === "playing"
          ? "♪ playing"
          : current && playback.status === "loading"
            ? "♪ buffering"
            : current && playback.status === "error"
              ? "♪ failed"
              : duration(track.duration)

      return {
        title: track.title,
        value: track.id,
        category: genre(track),
        description: track.artist,
        footer: state,
        footerColor: current && playback.status === "playing" ? theme.text.feedback.success.base : undefined,
        onSelect: () => {
          if (current && playing()) {
            player.stop()
            return
          }
          void player.play(track)
        },
      }
    }),
  )

  const titleView = () => {
    const playback = player.state.playback
    if (playback.status === "playing") return <text fg={theme.text.base}>♪ {playback.track.title}</text>
    if (playback.status === "loading") return <text fg={theme.text.muted}>♪ {playback.track.title} · buffering</text>
    if (playback.status === "error")
      return (
        <text fg={theme.text.feedback.error.base}>
          ♪ {playback.track?.title ?? "Music"} · {playback.message}
        </text>
      )
    return undefined
  }

  const libraryMessage = () => {
    const library = player.state.library
    if (library.status === "loading" || library.status === "idle") return "Loading tracks from Orbt Hub…"
    if (library.status === "error")
      return `Could not reach Orbt Hub (${library.message}). Start the hub or set ORBT_HUB_URL.`
    if (player.state.tracks.length === 0) return "No tracks on Orbt Hub yet. Upload one with `orbt hub music upload <file>`."
    return ""
  }

  return (
    <DialogSelect<string>
      title="Music"
      titleView={titleView()}
      options={options()}
      current={player.state.current || undefined}
      onCancel={() => dialog.clear()}
      emptyView={
        <box paddingLeft={DIALOG_LIST_INSET} paddingRight={DIALOG_LIST_INSET}>
          <text
            fg={player.state.library.status === "error" ? theme.text.feedback.error.base : theme.text.muted}
            wrapMode="word"
          >
            {libraryMessage()}
          </text>
        </box>
      }
      footer={
        <Show when={player.state.library.status === "ready"}>
          <text fg={theme.text.muted}>
            {`vol ${player.state.volume}%`}
            {player.state.hub ? ` · ${player.state.hub}` : ""}
          </text>
        </Show>
      }
      actions={[
        {
          command: "music.toggle",
          title: () => (playing() ? "stop" : "play"),
          selection: "none",
          onTrigger: () => void player.toggle(),
        },
        {
          command: "music.next",
          title: "next",
          selection: "none",
          onTrigger: () => player.next(),
        },
        {
          command: "music.previous",
          title: "previous",
          selection: "none",
          onTrigger: () => player.previous(),
        },
        {
          command: "music.volume_down",
          title: "vol −",
          selection: "none",
          onTrigger: () => player.setVolume(player.state.volume - player.volumeStep),
        },
        {
          command: "music.volume_up",
          title: "vol +",
          selection: "none",
          onTrigger: () => player.setVolume(player.state.volume + player.volumeStep),
        },
        {
          command: "music.reload",
          title: "reload",
          selection: "none",
          onTrigger: () => void player.load(true),
        },
      ]}
    />
  )
}
