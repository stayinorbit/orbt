import { createSignal } from "solid-js"
import type { MusicMood, MusicTrack } from "./types"
import { DEFAULT_TRACKS } from "./default-tracks"
import { cacheTrackForOffline, isTrackOffline, removeTrackFromOffline, resolveAudioSource } from "./cache"

export function createMusicModel() {
  const [tracks, setTracks] = createSignal<MusicTrack[]>(DEFAULT_TRACKS)
  const [currentIndex, setCurrentIndex] = createSignal(0)
  const [isPlaying, setIsPlaying] = createSignal(false)
  const [progress, setProgress] = createSignal(0)
  const [duration, setDuration] = createSignal(0)
  const [volume, setVolumeSignal] = createSignal(0.8)
  const [visible, setVisible] = createSignal(false)
  const [dockOpen, setDockOpen] = createSignal(false)
  const [minimized, setMinimized] = createSignal(false)
  const [tabOpened, setTabOpened] = createSignal(false)
  const [waveEnabled, setWaveEnabled] = createSignal(true)
  const [waveOpacity, setWaveOpacity] = createSignal(0.18)
  const [currentMood, setCurrentMood] = createSignal<MusicMood | "all">("all")
  const [offlineMap, setOfflineMap] = createSignal<Record<string, boolean>>({})

  let audio: HTMLAudioElement | undefined

  if (typeof window !== "undefined") {
    audio = new Audio()
    audio.preload = "auto"
    audio.volume = volume()

    audio.addEventListener("timeupdate", () => {
      if (audio) {
        setProgress(audio.currentTime)
        setDuration(audio.duration || 0)
      }
    })

    audio.addEventListener("ended", () => {
      nextTrack()
    })

    audio.addEventListener("error", () => {
      setIsPlaying(false)
    })

    // Pre-check offline status of default tracks
    void checkOfflineStatus()
    void fetchHubTracks()
  }

  async function fetchHubTracks() {
    try {
      const res = await fetch("https://hub.orbt.dev/api/music/tracks")

      if (!res.ok) return

      // SAFETY: the Hub track list is a JSON array; `Array.isArray` checks the outer shape and every field is coerced below.
      const data = (await res.json()) as Array<{
        id?: string
        title?: string
        artist?: string
        genre?: string
        duration?: number
        license?: string
      }>

      if (!Array.isArray(data)) return
      const validMoods: readonly MusicMood[] = ["lofi", "synthwave", "ambient", "chillhop"]

      const hubTracks: MusicTrack[] = data.map((item) => {
        return {
          id: String(item.id ?? ""),
          title: String(item.title ?? ""),
          artist: String(item.artist ?? "Unknown"),
          genre: validMoods.find((mood) => mood === item.genre) ?? "ambient",
          duration: Number(item.duration ?? 0),
          streamUrl: `https://hub.orbt.dev/api/music/tracks/${item.id}/stream`,
          license: String(item.license ?? "CC0"),
        }
      })

      setTracks((prev) => {
        const existing = new Set(prev.map((t) => t.id))
        const added = hubTracks.filter((t) => !existing.has(t.id))

        return [...prev, ...added]
      })
      void checkOfflineStatus()
    } catch {
      // Offline or Hub unreachable, continue with default tracks
    }
  }

  async function checkOfflineStatus() {
    const map: Record<string, boolean> = {}

    for (const track of tracks()) {
      map[track.id] = await isTrackOffline(track.streamUrl)
    }

    setOfflineMap(map)
  }

  const filteredTracks = () => {
    const mood = currentMood()

    if (mood === "all") return tracks()

    return tracks().filter((t) => t.genre === mood)
  }

  const currentTrack = () => {
    const list = filteredTracks()

    return list[currentIndex() % list.length] || tracks()[0]
  }

  async function loadAndPlay(track: MusicTrack) {
    if (!audio) return
    const src = await resolveAudioSource(track.streamUrl)
    audio.src = src
    audio.load()

    try {
      await audio.play()
      setIsPlaying(true)
    } catch {
      setIsPlaying(false)
    }
  }

  function togglePlay() {
    if (!audio) return
    const track = currentTrack()

    if (!track) return

    if (isPlaying()) {
      audio.pause()
      setIsPlaying(false)
    } else {
      if (!audio.src || audio.src === "" || audio.ended) {
        void loadAndPlay(track)
      } else {
        audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false))
      }
    }
  }

  function nextTrack() {
    const list = filteredTracks()

    if (list.length === 0) return
    setCurrentIndex((prev) => (prev + 1) % list.length)
    const next = currentTrack()

    if (next) {
      void loadAndPlay(next)
    }
  }

  function prevTrack() {
    const list = filteredTracks()

    if (list.length === 0) return
    setCurrentIndex((prev) => (prev - 1 + list.length) % list.length)
    const prev = currentTrack()

    if (prev) {
      void loadAndPlay(prev)
    }
  }

  function seek(seconds: number) {
    if (!audio) return
    audio.currentTime = seconds
    setProgress(seconds)
  }

  function setVolume(v: number) {
    const clamped = Math.max(0, Math.min(1, v))
    setVolumeSignal(clamped)

    if (audio) {
      audio.volume = clamped
    }
  }

  function toggleVisible() {
    setVisible((v) => !v)
  }

  function toggleDock() {
    setDockOpen((open) => !open)
  }

  function toggleMinimized() {
    setMinimized((m) => !m)
  }

  function toggleTab() {
    setTabOpened((t) => !t)
  }

  function playTrack(target: MusicTrack) {
    const list = filteredTracks()
    const idx = list.findIndex((t) => t.id === target.id)

    if (idx !== -1) {
      setCurrentIndex(idx)
    }

    void loadAndPlay(target)
  }

  function setMood(mood: MusicMood | "all") {
    setCurrentMood(mood)
    setCurrentIndex(0)
    const track = currentTrack()

    if (track && isPlaying()) {
      void loadAndPlay(track)
    }
  }

  async function toggleOffline(track: MusicTrack) {
    const isCached = offlineMap()[track.id]

    if (isCached) {
      await removeTrackFromOffline(track.streamUrl)
      setOfflineMap((m) => ({ ...m, [track.id]: false }))
    } else {
      const ok = await cacheTrackForOffline(track.streamUrl)

      if (ok) {
        setOfflineMap((m) => ({ ...m, [track.id]: true }))
      }
    }
  }

  return {
    tracks,
    setTracks,
    filteredTracks,
    currentTrack,
    isPlaying,
    progress,
    duration,
    volume,
    visible,
    dockOpen,
    setDockOpen,
    toggleDock,
    minimized,
    setMinimized,
    toggleMinimized,
    tabOpened,
    setTabOpened,
    toggleTab,
    waveEnabled,
    setWaveEnabled,
    waveOpacity,
    setWaveOpacity,
    playTrack,
    currentMood,
    offlineMap,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    setVisible,
    toggleVisible,
    setMood,
    toggleOffline,
  }
}

// Process-wide singleton instance for session views
export const musicStore = createMusicModel()
