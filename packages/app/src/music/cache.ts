const CACHE_NAME = "orbt-music-cache-v1"

/**
 * Checks if a track's audio stream is already stored offline in CacheStorage.
 */
export async function isTrackOffline(url: string): Promise<boolean> {
  if (typeof caches === "undefined") return false

  try {
    const cache = await caches.open(CACHE_NAME)
    const match = await cache.match(url)

    return !!match
  } catch {
    return false
  }
}

/**
 * Downloads and caches a track's audio stream for offline playback.
 */
export async function cacheTrackForOffline(url: string): Promise<boolean> {
  if (typeof caches === "undefined") return false

  try {
    const cache = await caches.open(CACHE_NAME)
    const response = await fetch(url)

    if (!response.ok) return false
    await cache.put(url, response)

    return true
  } catch {
    return false
  }
}

/**
 * Removes a cached track from offline storage.
 */
export async function removeTrackFromOffline(url: string): Promise<boolean> {
  if (typeof caches === "undefined") return false

  try {
    const cache = await caches.open(CACHE_NAME)

    return await cache.delete(url)
  } catch {
    return false
  }
}

/**
 * Resolves the audio source: if cached offline, returns an object URL from blob;
 * otherwise returns the original stream URL for progressive streaming.
 */
export async function resolveAudioSource(url: string): Promise<string> {
  if (typeof caches === "undefined") return url

  try {
    const cache = await caches.open(CACHE_NAME)
    const match = await cache.match(url)

    if (match) {
      const blob = await match.blob()

      return URL.createObjectURL(blob)
    }
  } catch {
    // Fallback to original URL
  }

  return url
}
