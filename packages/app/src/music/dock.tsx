import { Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { musicStore } from "./model"
import "./music.css"

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00"
  const minutes = Math.floor(seconds / 60)
  const rest = Math.floor(seconds % 60)

  return `${minutes}:${rest < 10 ? "0" : ""}${rest}`
}

/** A compact control strip that stays below the chat, above the bottom pane. */
export function MusicDock() {
  const store = musicStore
  const language = useLanguage()
  const track = () => store.currentTrack()
  const playing = () => store.isPlaying()

  return (
    <Show when={store.dockOpen()}>
      <div class="music-dock" data-slot="music-dock" aria-label={language.t("music.dock.controls")}>
        <div class="music-vinyl music-dock__art" data-playing={playing()} aria-hidden="true" />

        <div class="music-dock__meta">
          <span class="music-dock__title">{track()?.title ?? language.t("music.lounge.nowPlaying")}</span>
          <span class="music-dock__artist">{track()?.artist ?? ""}</span>
        </div>

        <span class="music-chip">{track()?.genre ?? "ambient"}</span>

        <div class="music-dock__progress">
          <span class="music-time">{formatTime(store.progress())}</span>
          <input
            type="range"
            class="music-range"
            min="0"
            max={store.duration() || 100}
            value={store.progress()}
            aria-label={language.t("music.lounge.nowPlaying")}
            onInput={(event) => store.seek(Number(event.currentTarget.value))}
          />
          <span class="music-time">{formatTime(store.duration())}</span>
        </div>

        <div class="music-dock__transport">
          <button
            type="button"
            class="music-icon-button"
            aria-label={language.t("music.dock.previous")}
            disabled={!track()}
            onClick={store.prevTrack}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 5h2v14H6zM19 5v14L9 12z" />
            </svg>
          </button>
          <button
            type="button"
            class="music-icon-button music-icon-button--primary"
            aria-label={playing() ? language.t("music.dock.pause") : language.t("music.dock.play")}
            onClick={store.togglePlay}
          >
            <Show
              when={playing()}
              fallback={
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M7 4l13 8-13 8z" />
                </svg>
              }
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4h4v16H7zM13 4h4v16h-4z" />
              </svg>
            </Show>
          </button>
          <button
            type="button"
            class="music-icon-button"
            aria-label={language.t("music.dock.next")}
            disabled={!track()}
            onClick={store.nextTrack}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M16 5h2v14h-2zM5 5l10 7-10 7z" />
            </svg>
          </button>
        </div>

        <div class="music-dock__volume">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M11 5L6 9H2v6h4l5 4z" />
            <path d="M15.5 8.5a5 5 0 010 7" />
          </svg>
          <input
            type="range"
            class="music-range"
            min="0"
            max="1"
            step="0.05"
            value={store.volume()}
            aria-label={language.t("music.dock.volume")}
            onInput={(event) => store.setVolume(Number(event.currentTarget.value))}
          />
        </div>

        <div class="music-dock__spacer" />

        <button type="button" class="music-dock__link" onClick={() => store.setTabOpened(true)}>
          {language.t("music.dock.openLounge")}
        </button>
        <button type="button" class="music-icon-button" aria-label={language.t("music.dock.expand")} onClick={store.toggleVisible}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </button>
        <button type="button" class="music-icon-button" aria-label={language.t("music.dock.hide")} onClick={store.toggleDock}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </Show>
  )
}
