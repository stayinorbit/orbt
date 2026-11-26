import type { AudioStream } from "@opentui/core"
import { Option, Schema } from "effect"
import { createStore } from "solid-js/store"
import { playStream } from "../audio"
import { errorMessage } from "../util/error"

/**
 * The TUI's terminal music player. Tracks stream from Orbt Hub through the same audio engine that plays
 * attention sounds, so nothing opens a browser tab and playback survives closing the dialog.
 */

const Track = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  artist: Schema.String,
  genre: Schema.optional(Schema.String),
  duration: Schema.optional(Schema.Number),
  streamUrl: Schema.optional(Schema.String),
  license: Schema.optional(Schema.String),
})

const Tracks = Schema.Array(Track)
const decodeTracks = Schema.decodeUnknownOption(Schema.fromJsonString(Tracks))

export type MusicTrack = Schema.Schema.Type<typeof Track>

export type MusicPlayback =
  | { readonly status: "stopped" }
  | { readonly status: "loading"; readonly track: MusicTrack }
  | { readonly status: "playing"; readonly track: MusicTrack }
  | { readonly status: "error"; readonly track?: MusicTrack; readonly message: string }

export type MusicLibrary =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready" }
  | { readonly status: "error"; readonly message: string }

const HUB_TIMEOUT_MS = 4000
const VOLUME_STEP = 10

const DEFAULT_TRACKS: MusicTrack[] = [
  {
    id: "track-lofi-1",
    title: "Midnight Code",
    artist: "Orbt Lofi Collective",
    genre: "lofi",
    duration: 180,
    streamUrl: "https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3",
    license: "CC0 Royalty Free",
  },
  {
    id: "track-dev-love-1",
    title: "Dev Love",
    artist: "Midnight Merge",
    genre: "lofi",
    duration: 178,
    streamUrl: "https://cdn.pixabay.com/download/audio/2023/02/14/audio_9f8e7d6c5b.mp3",
    license: "CC0 Royalty Free",
  },
  {
    id: "track-dev-love-2",
    title: "Commit Love",
    artist: "Git Heart",
    genre: "chillhop",
    duration: 165,
    streamUrl: "https://cdn.pixabay.com/download/audio/2023/06/02/audio_7a6b5c4d3e.mp3",
    license: "CC0 Royalty Free",
  },
]

const [state, setState] = createStore({
  library: { status: "ready" } as MusicLibrary,
  tracks: DEFAULT_TRACKS,
  hub: "",
  current: DEFAULT_TRACKS[0]?.id ?? "",
  playback: { status: "stopped" } as MusicPlayback,
  volume: 60,
  dockOpen: false,
})

let stream: AudioStream | undefined
let attempt = 0
let loading: Promise<void> | undefined

/** A configured hub wins. Otherwise try the local development hub before the hosted one. */
function hubCandidates() {
  const configured = process.env.ORBT_HUB_URL?.trim()
  if (configured) return [configured]
  return ["http://localhost:4000", "https://hub.orbt.dev"]
}

function trackUrl(hub: string, id: string) {
  return `${hub.replace(/\/+$/, "")}/api/music/tracks/${encodeURIComponent(id)}/stream`
}

function currentTrack() {
  return state.tracks.find((track) => track.id === state.current)
}

async function fetchTracks(hub: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), HUB_TIMEOUT_MS)
  try {
    const response = await fetch(`${hub.replace(/\/+$/, "")}/api/music/tracks`, { signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const decoded = decodeTracks(await response.text())
    if (Option.isNone(decoded)) throw new Error("unexpected response")
    return decoded.value
  } finally {
    clearTimeout(timer)
  }
}

function load(force = false) {
  if (!force && state.library.status === "ready") return Promise.resolve()
  if (loading) return loading
  setState("library", { status: "loading" })
  loading = (async () => {
    let failure = "No music hub responded"
    for (const hub of hubCandidates()) {
      try {
        const tracks = await fetchTracks(hub)
        setState("hub", hub)
        setState("tracks", tracks)
        setState("library", { status: "ready" })
        return
      } catch (error) {
        failure = `${hub.replace(/\/+$/, "")}: ${errorMessage(error)}`
      }
    }
    setState("library", { status: "error", message: failure })
  })().finally(() => {
    loading = undefined
  })
  return loading
}

async function play(track: MusicTrack) {
  const url = track.streamUrl ?? (state.hub ? trackUrl(state.hub, track.id) : undefined)
  if (!url) return
  const id = ++attempt
  stream?.dispose()
  stream = undefined
  setState("current", track.id)
  setState("playback", { status: "loading", track })
  try {
    const next = await playStream(url, { volume: state.volume / 100 })
    if (id !== attempt) {
      next.dispose()
      return
    }
    stream = next
    next.on("ended", () => {
      if (id === attempt) advance(track)
    })
    next.on("error", (error) => {
      if (id !== attempt) return
      stream = undefined
      setState("playback", { status: "error", track, message: errorMessage(error) })
    })
    setState("playback", { status: "playing", track })
  } catch (error) {
    if (id !== attempt) return
    setState("playback", { status: "error", track, message: errorMessage(error) })
  }
}

/** A finished track hands over to the next one; the last track stops. */
function advance(track: MusicTrack) {
  const index = state.tracks.findIndex((item) => item.id === track.id)
  const next = index >= 0 ? state.tracks[index + 1] : undefined
  if (next) {
    void play(next)
    return
  }
  stop()
}

function stop() {
  attempt++
  stream?.dispose()
  stream = undefined
  setState("playback", { status: "stopped" })
}

function step(delta: number) {
  if (state.tracks.length === 0) return
  const index = state.tracks.findIndex((track) => track.id === state.current)
  const base = index < 0 ? 0 : index
  const next = state.tracks[(base + delta + state.tracks.length) % state.tracks.length]
  if (next) void play(next)
}

async function toggle() {
  if (state.playback.status === "playing" || state.playback.status === "loading") {
    stop()
    return
  }
  await load()
  const track = currentTrack() ?? state.tracks[0]
  if (track) await play(track)
}

/** Opens the player: loads the library and starts the current or first track when nothing is playing. */
async function open() {
  await load()
  if (state.playback.status === "playing" || state.playback.status === "loading") return
  const track = currentTrack() ?? state.tracks[0]
  if (track) await play(track)
}

function setVolume(value: number) {
  const volume = Math.min(100, Math.max(0, Math.round(value)))
  setState("volume", volume)
  stream?.setVolume(volume / 100)
}

/** The dock is an always-visible control strip below the chat, independent of dialogs and composer tabs. */
function showDock() {
  setState("dockOpen", true)
}

function toggleDock() {
  setState("dockOpen", (open) => !open)
}

function dispose() {
  attempt++
  stream?.dispose()
  stream = undefined
}

process.once("exit", dispose)

export const musicPlayer = {
  get state() {
    return state
  },
  volumeStep: VOLUME_STEP,
  load,
  open,
  play,
  toggle,
  stop,
  next: () => step(1),
  previous: () => step(-1),
  setVolume,
  showDock,
  toggleDock,
  dispose,
}
