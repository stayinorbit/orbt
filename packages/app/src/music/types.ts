export type MusicMood = "lofi" | "synthwave" | "ambient" | "chillhop"

export function isMusicMood(value: string): value is MusicMood {
  return value === "lofi" || value === "synthwave" || value === "ambient" || value === "chillhop"
}

export type MusicTrack = {
  id: string
  title: string
  artist: string
  genre: MusicMood
  duration: number // in seconds
  streamUrl: string
  coverUrl?: string
  license?: string
  offline?: boolean
}
