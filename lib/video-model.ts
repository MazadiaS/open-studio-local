/** The AI Gateway video model every generation runs on. */
export const VIDEO_MODEL = "bytedance/seedance-2.5"
export const VIDEO_MODEL_NAME = "Seedance 2.5"

/** Clip lengths offered in the UI; Seedance 2.5 accepts 4 to 30 seconds. */
export const DURATIONS = [5, 10, 15, 30] as const

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"] as const

/** Resolution tiers Seedance 2.5 accepts through AI Gateway. */
export const RESOLUTIONS = {
  "480p": "864x480",
  "720p": "1280x720",
  "1080p": "1920x1080",
} as const

export type Duration = (typeof DURATIONS)[number]
export type AspectRatio = (typeof ASPECT_RATIOS)[number]
export type Resolution = keyof typeof RESOLUTIONS

export type VideoSettings = {
  prompt: string
  duration: Duration
  aspectRatio: AspectRatio
  resolution: Resolution
  audio: boolean
}

/** What `POST /api/video/status` answers with. */
export type VideoStatusResponse =
  | { status: "pending" }
  | { status: "completed"; url: string }
  | { status: "error"; error: string }

/**
 * Approximate USD per second of output, from public Seedance 2.5 listings.
 * Only used to show an estimate before generating; the gateway bill is the
 * source of truth.
 */
const USD_PER_SECOND: Record<Resolution, number> = {
  "480p": 0.103,
  "720p": 0.231,
  "1080p": 0.569,
}

export function estimateCost({
  duration,
  resolution,
}: Pick<VideoSettings, "duration" | "resolution">) {
  return duration * USD_PER_SECOND[resolution]
}

/** Validates an untrusted request body. Returns null when it is malformed. */
export function parseVideoSettings(body: unknown): VideoSettings | null {
  if (typeof body !== "object" || body === null) return null
  const { prompt, duration, aspectRatio, resolution, audio } = body as Record<
    string,
    unknown
  >

  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return null
  }
  if (!DURATIONS.includes(duration as Duration)) return null
  if (!ASPECT_RATIOS.includes(aspectRatio as AspectRatio)) return null
  if (typeof resolution !== "string" || !(resolution in RESOLUTIONS)) return null
  if (typeof audio !== "boolean") return null

  return {
    prompt: prompt.trim(),
    duration: duration as Duration,
    aspectRatio: aspectRatio as AspectRatio,
    resolution: resolution as Resolution,
    audio,
  }
}
