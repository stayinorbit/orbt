import { createMemo, Show } from "solid-js"
import { TextAttributes } from "@opentui/core"
import { Keymap } from "../../context/keymap"
import { useTheme } from "../../context/theme"
import { musicPlayer } from "../../music/player"

/** A compact control strip that stays below the chat while you keep working. */
export function MusicDock() {
  const theme = useTheme()
  const player = musicPlayer
  const keymap = Keymap.use()

  const playing = () => player.state.playback.status === "playing" || player.state.playback.status === "loading"
  const track = createMemo(() => player.state.tracks.find((item) => item.id === player.state.current))
  const volumeBars = createMemo(() => {
    const filled = Math.round((player.state.volume / 100) * 8)
    return "█".repeat(filled) + "░".repeat(8 - filled)
  })

  const status = () => {
    const playback = player.state.playback

    if (playback.status === "playing") return "playing"
    if (playback.status === "loading") return "buffering"
    if (playback.status === "error") return "error"
    return "paused"
  }

  return (
    <Show when={player.state.dockOpen}>
      <box
        flexDirection="row"
        alignItems="center"
        gap={1}
        flexShrink={0}
        paddingLeft={1}
        paddingRight={1}
        border={["top"]}
        borderColor={theme.border.base}
      >
        <text fg={playing() ? theme.text.feedback.success.base : theme.text.muted} attributes={TextAttributes.BOLD}>
          {playing() ? "♪" : "■"}
        </text>
        <Show
          when={track()}
          fallback={<text fg={theme.text.muted}>No track</text>}
        >
          {(current) => (
            <>
              <text fg={theme.text.base} attributes={TextAttributes.BOLD}>
                {current().title}
              </text>
              <text fg={theme.text.muted} attributes={TextAttributes.DIM}>
                {current().artist}
              </text>
            </>
          )}
        </Show>
        <text fg={playing() ? theme.text.feedback.success.base : theme.text.muted}>{status()}</text>
        <text fg={theme.text.muted}>·</text>
        <text fg={theme.text.muted} attributes={TextAttributes.DIM}>
          {volumeBars()}
        </text>
        <text fg={theme.text.muted}>{`${player.state.volume}%`}</text>
        <text fg={theme.text.action.secondary.base} onMouseUp={() => void player.toggle()}>
          {playing() ? "❚❚" : "▶"}
        </text>
        <text fg={theme.text.base} onMouseUp={() => player.previous()}>
          ◀
        </text>
        <text fg={theme.text.base} onMouseUp={() => player.next()}>
          ▶
        </text>
        <text fg={theme.text.action.secondary.base} onMouseUp={() => keymap.dispatch("session.composer.music")}>
          controls
        </text>
        <text fg={theme.text.muted} attributes={TextAttributes.DIM} onMouseUp={() => player.toggleDock()}>
          ✕
        </text>
      </box>
    </Show>
  )
}
