import { parseVideoSettings, type VideoSettings } from "@/lib/video-model"

const STORAGE_KEY = "openstudio:pending-generation"
/** Long enough to sign in or sign up, short enough that a stale one never fires. */
const MAX_AGE_MS = 10 * 60 * 1000

/**
 * Remembers a generation that a signed-out visitor asked for, so it can start
 * once they have signed in. It lives in localStorage because a social sign-in
 * leaves the page and comes back.
 */
export function savePendingGeneration(settings: VideoSettings) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ settings, savedAt: Date.now() })
    )
  } catch {
    // Without storage the visitor just clicks Generate again after signing in.
  }
}

function readAndForget(): VideoSettings | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return null
    localStorage.removeItem(STORAGE_KEY)

    const { settings, savedAt } = JSON.parse(stored)
    if (typeof savedAt !== "number" || Date.now() - savedAt > MAX_AGE_MS) {
      return null
    }
    return parseVideoSettings(settings)
  } catch {
    return null
  }
}

/**
 * Returns the remembered generation and forgets it, so it can only start once.
 * Returns null when there is none, or it is too old or malformed.
 *
 * Every open tab hears about a sign-in, so the read and the delete happen
 * under a cross-tab lock: only one tab gets the generation.
 */
export async function takePendingGeneration(): Promise<VideoSettings | null> {
  // Web Locks need a secure context; without them this is best effort.
  if (!navigator.locks) return readAndForget()

  try {
    return await navigator.locks.request(STORAGE_KEY, readAndForget)
  } catch {
    return null
  }
}
