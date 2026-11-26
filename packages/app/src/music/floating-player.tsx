import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { musicStore } from "./model"
import { isMusicMood, type MusicMood, type MusicTrack } from "./types"
import "./music.css"

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00"
  const minutes = Math.floor(seconds / 60)
  const rest = Math.floor(seconds % 60)

  return `${minutes}:${rest < 10 ? "0" : ""}${rest}`
}

const moods: (MusicMood | "all")[] = ["all", "lofi", "synthwave", "ambient", "chillhop"]

export function FloatingMusicPlayer() {
  const store = musicStore
  const language = useLanguage()
  const track = () => store.currentTrack()
  const playing = () => store.isPlaying()

  const isOffline = createMemo(() => {
    const current = track()

    return current ? !!store.offlineMap()[current.id] : false
  })

  const [showUpload, setShowUpload] = createSignal(false)
  const [uploading, setUploading] = createSignal(false)
  const [uploadProgress, setUploadProgress] = createSignal("")
  const [uploadTitle, setUploadTitle] = createSignal("")
  const [uploadArtist, setUploadArtist] = createSignal("")
  const [uploadGenre, setUploadGenre] = createSignal<MusicMood>("ambient")
  let fileInputRef: HTMLInputElement | undefined

  async function uploadTrackChunked(file: File) {
    setUploading(true)
    setUploadProgress(language.t("music.player.preparing"))
    const chunkSize = 1024 * 512
    const totalChunks = Math.ceil(file.size / chunkSize)
    const uploadID = `track_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const ext = file.name.split(".").pop() || "mp3"
    const hubBase = import.meta.env.VITE_HUB_URL || "https://hub.orbt.dev"

    try {
      for (let index = 0; index < totalChunks; index++) {
        const start = index * chunkSize
        const end = Math.min(file.size, start + chunkSize)
        const form = new FormData()
        form.append("uploadID", uploadID)
        form.append("chunkIndex", String(index))
        form.append("totalChunks", String(totalChunks))
        form.append("title", uploadTitle() || file.name.replace(/\.[^/.]+$/, ""))
        form.append("artist", uploadArtist() || "Community Artist")
        form.append("genre", uploadGenre())
        form.append("license", "CC0")
        form.append("ext", ext)
        form.append("chunk", file.slice(start, end), `part_${index}`)
        setUploadProgress(language.t("music.player.uploading", { percent: Math.round(((index + 1) / totalChunks) * 100) }))

        const response = await fetch(`${hubBase}/api/music/upload/chunk`, { method: "POST", body: form })

        if (!response.ok) throw new Error("Chunk upload failed")

        // SAFETY: the Hub upload response is JSON with an optional `done` flag and a track summary.
        const json = (await response.json()) as {
          done?: boolean
          track?: { id?: string; title?: string; artist?: string; genre?: string; duration?: number; license?: string }
        }

        if (json.done && json.track) {
          const newTrack: MusicTrack = {
            id: String(json.track.id ?? uploadID),
            title: String(json.track.title ?? uploadTitle() ?? file.name),
            artist: String(json.track.artist ?? uploadArtist() ?? "Community"),
            genre: uploadGenre(),
            duration: Number(json.track.duration ?? 0),
            streamUrl: `${hubBase}/api/music/tracks/${json.track.id}/stream`,
            license: String(json.track.license ?? "CC0"),
          }

          store.setTracks((previous) => [newTrack, ...previous])
          setUploadProgress(language.t("music.player.uploadDone"))
          setTimeout(() => {
            setShowUpload(false)
            setUploading(false)
            setUploadProgress("")
            setUploadTitle("")
            setUploadArtist("")
          }, 1200)

          return
        }
      }
    } catch {
      setUploadProgress(language.t("music.player.uploadFailed"))
      setTimeout(() => setUploading(false), 2500)
    }
  }

  return (
    <Show when={store.visible()}>
      <Show
        when={!store.minimized()}
        fallback={
          <aside
            class="music-player music-player--minimized"
            aria-label={language.t("music.player.title")}
          >
            <div class="music-vinyl music-dock__art" data-playing={playing()} aria-hidden="true" />
            <button type="button" class="music-dock__link" onClick={() => store.setMinimized(false)}>
              {track()?.title ?? "—"}
            </button>
            <button type="button" class="music-icon-button" aria-label={language.t("music.dock.play")} onClick={store.togglePlay}>
              <Show
                when={playing()}
                fallback={
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7 4l13 8-13 8z" />
                  </svg>
                }
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M7 4h4v16H7zM13 4h4v16h-4z" />
                </svg>
              </Show>
            </button>
            <button type="button" class="music-icon-button" aria-label={language.t("music.dock.expand")} onClick={() => store.setMinimized(false)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
            </button>
            <button type="button" class="music-icon-button" aria-label={language.t("music.player.hide")} onClick={() => store.setVisible(false)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </aside>
        }
      >
        <aside class="music-player" aria-label={language.t("music.player.title")}>
          <div class="music-player__header">
            <div class="music-vinyl music-player__art" data-playing={playing()} aria-hidden="true" />
            <div class="music-player__meta">
              <span class="music-player__title">{track()?.title ?? "—"}</span>
              <span class="music-player__artist">{track()?.artist ?? ""}</span>
            </div>
            <div class="music-player__toolbar">
              <button
                type="button"
                class="music-icon-button"
                aria-label={language.t("music.player.lounge")}
                onClick={() => {
                  store.setTabOpened(true)
                  store.setVisible(false)
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </button>
              <button
                type="button"
                class="music-icon-button"
                data-active={showUpload()}
                aria-label={language.t("music.player.upload")}
                onClick={() => setShowUpload(!showUpload())}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                  <path d="M17 8l-5-5-5 5M12 3v12" />
                </svg>
              </button>
              <button
                type="button"
                class="music-icon-button"
                data-active={isOffline()}
                aria-label={isOffline() ? language.t("music.player.offlineReady") : language.t("music.player.offline")}
                onClick={() => {
                  const current = track()

                  if (current) void store.toggleOffline(current)
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                  <path d="M7 10l5 5 5-5M12 15V3" />
                </svg>
              </button>
              <button type="button" class="music-icon-button" aria-label={language.t("music.player.minimize")} onClick={() => store.setMinimized(true)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M5 12h14" />
                </svg>
              </button>
              <button type="button" class="music-icon-button" aria-label={language.t("music.player.hide")} onClick={() => store.setVisible(false)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <Show when={showUpload()}>
            <div class="music-player__upload">
              <span class="music-lounge__upload-title">{language.t("music.player.uploadHeading")}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                class="music-input"
              />
              <div class="music-player__upload-row">
                <input type="text" class="music-input" placeholder={language.t("music.player.trackTitle")} value={uploadTitle()} onInput={(event) => setUploadTitle(event.currentTarget.value)} />
                <input type="text" class="music-input" placeholder={language.t("music.player.artist")} value={uploadArtist()} onInput={(event) => setUploadArtist(event.currentTarget.value)} />
              </div>
              <div class="music-player__upload-row">
                <select
                  class="music-input"
                  value={uploadGenre()}
                  onChange={(event) => {
                    if (isMusicMood(event.currentTarget.value)) setUploadGenre(event.currentTarget.value)
                  }}
                >
                  <For each={moods.slice(1)}>{(mood) => <option value={mood}>{mood}</option>}</For>
                </select>
                <button
                  type="button"
                  class="music-button"
                  disabled={uploading()}
                  onClick={() => {
                    const file = fileInputRef?.files?.[0]

                    if (file) void uploadTrackChunked(file)
                  }}
                >
                  {uploading() ? language.t("music.player.uploading") : language.t("music.player.uploadAction")}
                </button>
              </div>
              <Show when={uploadProgress()}>
                <span class="music-time">{uploadProgress()}</span>
              </Show>
            </div>
          </Show>

          <div class="music-player__section">
            <div class="music-player__progress">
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
          </div>

          <div class="music-player__section">
            <div class="music-player__moods">
              <For each={moods}>
                {(mood) => (
                  <button
                    type="button"
                    class="music-chip"
                    data-active={store.currentMood() === mood}
                    onClick={() => store.setMood(mood)}
                  >
                    {mood === "all" ? language.t("music.player.all") : mood}
                  </button>
                )}
              </For>
            </div>
            <div class="music-player__controls">
              <button type="button" class="music-icon-button" aria-label={language.t("music.dock.previous")} onClick={store.prevTrack}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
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
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M7 4l13 8-13 8z" />
                    </svg>
                  }
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7 4h4v16H7zM13 4h4v16h-4z" />
                  </svg>
                </Show>
              </button>
              <button type="button" class="music-icon-button" aria-label={language.t("music.dock.next")} onClick={store.nextTrack}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M16 5h2v14h-2zM5 5l10 7-10 7z" />
                </svg>
              </button>
              <div class="music-dock__volume">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7" />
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
            </div>
          </div>
        </aside>
      </Show>
    </Show>
  )
}
