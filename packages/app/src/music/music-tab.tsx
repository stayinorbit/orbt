import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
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

export function MusicTabModal() {
  const store = musicStore
  const language = useLanguage()
  const track = () => store.currentTrack()
  const playing = () => store.isPlaying()

  const [search, setSearch] = createSignal("")
  const [showUpload, setShowUpload] = createSignal(false)
  const [uploading, setUploading] = createSignal(false)
  const [uploadProgress, setUploadProgress] = createSignal("")
  const [uploadTitle, setUploadTitle] = createSignal("")
  const [uploadArtist, setUploadArtist] = createSignal("")
  const [uploadGenre, setUploadGenre] = createSignal<MusicMood>("ambient")
  let fileInputRef: HTMLInputElement | undefined

  const displayedTracks = createMemo(() => {
    const query = search().toLowerCase().trim()
    const mood = store.currentMood()
    let list = store.tracks()

    if (mood !== "all") list = list.filter((item) => item.genre === mood)

    if (query) {
      list = list.filter((item) => item.title.toLowerCase().includes(query) || item.artist.toLowerCase().includes(query))
    }

    return list
  })

  onMount(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !store.tabOpened()) return

      if (showUpload()) {
        setShowUpload(false)

        return
      }

      store.setTabOpened(false)
    }

    window.addEventListener("keydown", onKeyDown)
    onCleanup(() => window.removeEventListener("keydown", onKeyDown))
  })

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
        const form = new FormData()
        form.append("uploadID", uploadID)
        form.append("chunkIndex", String(index))
        form.append("totalChunks", String(totalChunks))
        form.append("title", uploadTitle() || file.name.replace(/\.[^/.]+$/, ""))
        form.append("artist", uploadArtist() || "Community Artist")
        form.append("genre", uploadGenre())
        form.append("license", "CC0")
        form.append("ext", ext)
        form.append("chunk", file.slice(index * chunkSize, Math.min(file.size, (index + 1) * chunkSize)), `part_${index}`)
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
          setUploadProgress(language.t("music.lounge.uploadDone"))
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
      setUploadProgress(language.t("music.lounge.uploadFailed"))
      setTimeout(() => setUploading(false), 2500)
    }
  }

  return (
    <Show when={store.tabOpened()}>
      <div class="music-lounge-backdrop" role="presentation" onClick={() => store.setTabOpened(false)}>
        <section
          class="music-lounge"
          role="dialog"
          aria-modal="true"
          aria-label={language.t("music.lounge.title")}
          onClick={(event) => event.stopPropagation()}
        >
          <header class="music-lounge__header">
            <div class="music-lounge__heading">
              <span class="music-lounge__mark" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </span>
              <div>
                <h2 class="music-lounge__title">{language.t("music.lounge.title")}</h2>
                <p class="music-lounge__subtitle">{language.t("music.lounge.subtitle")}</p>
              </div>
            </div>
            <div class="music-player__toolbar">
              <button type="button" class="music-button" onClick={() => setShowUpload(true)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                  <path d="M17 8l-5-5-5 5M12 3v12" />
                </svg>
                {language.t("music.lounge.upload")}
              </button>
              <button type="button" class="music-icon-button" aria-label={language.t("common.close")} onClick={() => store.setTabOpened(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </header>

          <div class="music-lounge__body">
            <div class="music-lounge__hero">
              <div class="music-vinyl music-lounge__art" data-playing={playing()} aria-hidden="true" />
              <div class="music-lounge__hero-meta">
                <div>
                  <span class="music-chip">{track()?.genre ?? "ambient"}</span>
                  <h3 class="music-lounge__hero-title">{track()?.title ?? "—"}</h3>
                  <p class="music-lounge__hero-artist">{track()?.artist ?? ""}</p>
                </div>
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
                <div class="music-player__controls">
                  <button type="button" class="music-icon-button" aria-label={language.t("music.dock.previous")} onClick={store.prevTrack}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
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
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M7 4l13 8-13 8z" />
                        </svg>
                      }
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M7 4h4v16H7zM13 4h4v16h-4z" />
                      </svg>
                    </Show>
                  </button>
                  <button type="button" class="music-icon-button" aria-label={language.t("music.dock.next")} onClick={store.nextTrack}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M16 5h2v14h-2zM5 5l10 7-10 7z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="music-chip"
                    data-active={!!store.offlineMap()[track()?.id ?? ""]}
                    onClick={() => {
                      const current = track()

                      if (current) void store.toggleOffline(current)
                    }}
                  >
                    {store.offlineMap()[track()?.id ?? ""] ? language.t("music.lounge.offlineReady") : language.t("music.lounge.saveOffline")}
                  </button>
                </div>
                <div class="music-lounge__sliders">
                  <label class="music-lounge__slider">
                    {language.t("music.lounge.volume")}
                    <input type="range" class="music-range" min="0" max="1" step="0.05" value={store.volume()} onInput={(event) => store.setVolume(Number(event.currentTarget.value))} />
                  </label>
                  <label class="music-lounge__slider">
                    {language.t("music.lounge.waves")}
                    <input type="range" class="music-range" min="0" max="0.5" step="0.02" value={store.waveOpacity()} onInput={(event) => store.setWaveOpacity(Number(event.currentTarget.value))} />
                  </label>
                </div>
              </div>
            </div>

            <div class="music-lounge__filters">
              <div class="music-lounge__moods">
                <For each={moods}>
                  {(mood) => (
                    <button type="button" class="music-chip" data-active={store.currentMood() === mood} onClick={() => store.setMood(mood)}>
                      {mood === "all" ? language.t("music.player.all") : mood}
                    </button>
                  )}
                </For>
              </div>
              <div class="music-lounge__search">
                <svg class="music-lounge__search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                <input type="text" class="music-input" placeholder={language.t("music.lounge.search")} value={search()} onInput={(event) => setSearch(event.currentTarget.value)} />
              </div>
            </div>

            <div class="music-lounge__list">
              <Show when={displayedTracks().length > 0} fallback={<div class="music-lounge__empty">{language.t("music.lounge.empty")}</div>}>
                <For each={displayedTracks()}>
                  {(item, index) => {
                    const current = () => track()?.id === item.id
                    const cached = () => !!store.offlineMap()[item.id]

                    return (
                      <div
                        class="music-lounge__row"
                        data-current={current()}
                        role="button"
                        tabindex="0"
                        onClick={() => store.playTrack(item)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") store.playTrack(item)
                        }}
                      >
                        <span class="music-lounge__row-main">
                          <span class="music-lounge__row-index">
                            {current() && playing() ? "♪" : String(index() + 1)}
                          </span>
                          <span>
                            <span class="music-lounge__row-title">{item.title}</span>
                            <span class="music-lounge__row-artist">{item.artist}</span>
                          </span>
                        </span>
                        <span class="music-lounge__row-end">
                          <span class="music-chip">{item.genre}</span>
                          <span class="music-time">{item.duration ? formatTime(item.duration) : "—"}</span>
                          <button
                            type="button"
                            class="music-icon-button"
                            data-active={cached()}
                            aria-label={cached() ? language.t("music.lounge.offlineReady") : language.t("music.lounge.saveOffline")}
                            onClick={(event) => {
                              event.stopPropagation()
                              void store.toggleOffline(item)
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                              <path d="M7 10l5 5 5-5M12 15V3" />
                            </svg>
                          </button>
                        </span>
                      </div>
                    )
                  }}
                </For>
              </Show>
            </div>
          </div>
        </section>

        <Show when={showUpload()}>
          <div class="music-lounge__upload" role="presentation" onClick={() => setShowUpload(false)}>
            <div class="music-lounge__upload-card" role="dialog" aria-modal="true" aria-label={language.t("music.lounge.uploadHeading")} onClick={(event) => event.stopPropagation()}>
              <h3 class="music-lounge__upload-title">{language.t("music.lounge.uploadHeading")}</h3>
              <input ref={fileInputRef} type="file" accept="audio/*" class="music-input" />
              <input type="text" class="music-input" placeholder={language.t("music.lounge.trackTitle")} value={uploadTitle()} onInput={(event) => setUploadTitle(event.currentTarget.value)} />
              <input type="text" class="music-input" placeholder={language.t("music.lounge.artist")} value={uploadArtist()} onInput={(event) => setUploadArtist(event.currentTarget.value)} />
              <select
                class="music-input"
                value={uploadGenre()}
                onChange={(event) => {
                  if (isMusicMood(event.currentTarget.value)) setUploadGenre(event.currentTarget.value)
                }}
              >
                <For each={moods.slice(1)}>{(mood) => <option value={mood}>{mood}</option>}</For>
              </select>
              <div class="music-lounge__upload-actions">
                <Show when={uploadProgress()}>
                  <span class="music-time">{uploadProgress()}</span>
                </Show>
                <button
                  type="button"
                  class="music-button"
                  disabled={uploading()}
                  onClick={() => {
                    const file = fileInputRef?.files?.[0]

                    if (file) void uploadTrackChunked(file)
                  }}
                >
                  {uploading() ? language.t("music.player.uploading") : language.t("music.lounge.uploadAction")}
                </button>
              </div>
            </div>
          </div>
        </Show>
      </div>
    </Show>
  )
}
