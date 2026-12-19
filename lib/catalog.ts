/**
 * Every model the studio offers, with what it accepts and what it costs.
 *
 * Local edition: generation runs on this PC through ComfyUI, so nothing is
 * paid for. What a generation "costs" is the time it holds the GPU. The
 * `credits` a job carries are its estimated GPU minutes, measured on this
 * RTX 3060 (MiniMax H3, 8 steps: 864x480 5 s about 4-5 min, 1344x768 5 s
 * about 15 min).
 */

/** Estimated GPU seconds, in whole minutes. Nothing is free. */
export function toCredits(gpuSeconds: number) {
  return Math.max(1, Math.ceil(gpuSeconds / 60))
}

/** "~1 min", "~15 min" of GPU time. */
export function formatCredits(minutes: number) {
  return `~${minutes.toLocaleString()} min`
}

// ---------------------------------------------------------------- video

/** H3's two working sizes here: its 480p draft and its native 768p maximum. */
export const RESOLUTIONS = {
  "480p": "864x480",
  "768p": "1344x768",
} as const

export type Resolution = keyof typeof RESOLUTIONS

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"] as const
export type AspectRatio = (typeof ASPECT_RATIOS)[number]

/**
 * Width and height for a size and ratio: the pixel count of the size's 16:9
 * frame, reshaped to the ratio, on a 32-pixel grid (864x480, 480x864, 640x640,
 * 1344x768, 1024x1024...).
 */
export function dimensions(resolution: Resolution, aspectRatio: AspectRatio) {
  const [baseWidth, baseHeight] = RESOLUTIONS[resolution].split("x").map(Number)
  const pixels = baseWidth * baseHeight
  const [w, h] = aspectRatio.split(":").map(Number)
  const ratio = w / h
  const snap = (value: number) => Math.max(256, Math.round(value / 32) * 32)
  return { width: snap(Math.sqrt(pixels * ratio)), height: snap(Math.sqrt(pixels / ratio)) }
}

export type VideoModel = {
  /** Our own id for the local model. */
  id: string
  name: string
  vendor: string
  description: string
  durations: readonly number[]
  aspectRatios: readonly AspectRatio[]
  resolutions: readonly Resolution[]
  /** Which frames the model can be pinned to. */
  frames: "start-and-end" | "start"
  /** Takes the output ratio from the start frame instead of a fixed one. */
  adaptiveRatio: boolean
  /** GPU seconds per second of clip on this PC. */
  gpuSecondsPerSecond: (resolution: Resolution, audio: boolean) => number
}

export const VIDEO_MODELS: readonly VideoModel[] = [
  {
    id: "local/minimax-h3",
    name: "MiniMax H3",
    vendor: "Local · RTX 3060",
    description: "Video with native sound, 8-step turbo, on this PC",
    durations: [3, 5],
    aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4"],
    resolutions: ["480p", "768p"],
    frames: "start-and-end",
    adaptiveRatio: false,
    // Measured: 864x480 5 s 245-330 s, 1344x768 5 s 917 s (2026-12-19).
    gpuSecondsPerSecond: (resolution) => ({ "480p": 60, "768p": 185 })[resolution],
  },
]

export function getVideoModel(id: string) {
  return VIDEO_MODELS.find((model) => model.id === id)
}

// ----------------------------------------------------------- video edit

/**
 * The model behind Edit Video. Local edition: editing needs the H3 ref2va
 * or ControlNet models, which are not installed, so the route refuses it.
 */
export const EDIT_MODEL = VIDEO_MODELS[0]

export const EDIT_MODES = [
  {
    id: "motion",
    name: "Motion transfer",
    description: "Keep the motion, camera and timing. Rebuild the cast, scene and look.",
    image: "/art/modes/motion.jpg",
  },
  {
    id: "swap",
    name: "Objects swap",
    description: "Change one element, like a person, product or outfit. The rest stays.",
    image: "/art/modes/swap.jpg",
  },
] as const

export type EditMode = (typeof EDIT_MODES)[number]["id"]

/** The steps of the edit workflow, in order, as the task reports them. */
export const EDIT_STEPS = [
  "Reading your clip",
  "Writing the direction",
  "Generating the new video",
  "Saving",
] as const

export const EDIT_CLIP_SECONDS = { min: 4, max: 30 } as const
export const EDIT_MAX_REFERENCES = 4

// -------------------------------------------------------------- studios

/** H3 behind Cinema Studio: both frames, native audio. */
export const CINEMA_MODEL = VIDEO_MODELS[0]
/** H3 behind Marketing Studio: the first product photo is the start frame. */
export const MARKETING_MODEL = VIDEO_MODELS[0]
/** Ads are short: the lengths Marketing Studio offers. */
export const MARKETING_DURATIONS = [3, 5] as const
/** The models that speak: they generate a voice with the picture. */
export const LIPSYNC_MODELS: readonly VideoModel[] = [VIDEO_MODELS[0]]
/** A talking clip is one line, so the long durations are left out. */
export const LIPSYNC_MAX_SECONDS = 15

export function getLipsyncModel(id: string) {
  return LIPSYNC_MODELS.find((model) => model.id === id)
}

export function lipsyncDurations(model: VideoModel) {
  return model.durations.filter((duration) => duration <= LIPSYNC_MAX_SECONDS)
}

// ---------------------------------------------------------------- image

export const IMAGE_ASPECT_RATIOS = ["1:1", "3:4", "4:3", "9:16", "16:9"] as const
export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIOS)[number]

export const IMAGE_MAX_COUNT = 4
export const IMAGE_MAX_REFERENCES = 4

export type ImageModel = {
  id: string
  name: string
  vendor: string
  description: string
  /** How many reference images an edit may attach; 0 means prompt only. */
  maxReferences: number
  usdPerImage: number
}

export const IMAGE_MODELS: readonly ImageModel[] = [
  {
    id: "bytedance/seedream-4.5",
    name: "Seedream 4.5",
    vendor: "ByteDance",
    description: "Precise, and good with references",
    maxReferences: IMAGE_MAX_REFERENCES,
    usdPerImage: 0.04,
  },
  {
    id: "bfl/flux-kontext-pro",
    name: "FLUX.1 Kontext Pro",
    vendor: "Black Forest Labs",
    description: "Edits one image from a text instruction",
    maxReferences: 1,
    usdPerImage: 0.04,
  },
  {
    id: "recraft/recraft-v4.1",
    name: "Recraft V4.1",
    vendor: "Recraft",
    description: "Design taste and clean typography",
    maxReferences: 0,
    usdPerImage: 0.035,
  },
  {
    id: "spacexai/grok-imagine-image",
    name: "Grok Imagine",
    vendor: "SpaceXAI",
    description: "Very fast drafts",
    maxReferences: 0,
    usdPerImage: 0.02,
  },
]

export function getImageModel(id: string) {
  return IMAGE_MODELS.find((model) => model.id === id)
}

// ---------------------------------------------------------------- audio

export const SPEECH_MAX_CHARS = 3000

export type SpeechModel = {
  id: string
  name: string
  description: string
  usdPerChar: number
}

export const SPEECH_MODELS: readonly SpeechModel[] = [
  {
    id: "elevenlabs/eleven-v4",
    name: "Eleven v4",
    description: "The most expressive delivery",
    usdPerChar: 0.00008,
  },
  {
    id: "elevenlabs/eleven-v4-turbo",
    name: "Eleven v4 Turbo",
    description: "Half the cost, nearly as natural",
    usdPerChar: 0.00004,
  },
]

export function getSpeechModel(id: string) {
  return SPEECH_MODELS.find((model) => model.id === id)
}

export type Voice = {
  /** ElevenLabs voice id. */
  id: string
  name: string
  gender: "Female" | "Male"
  tone: string
  /** Swatch color, so voices are told apart at a glance. */
  color: string
}

export const VOICES: readonly Voice[] = [
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", gender: "Female", tone: "Calm narrator", color: "#d1fe17" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Bella", gender: "Female", tone: "Soft and warm", color: "#ff7ab6" },
  { id: "MF3mGyEYCl7XYWbV6V6O", name: "Elli", gender: "Female", tone: "Bright and young", color: "#5ec8ff" },
  { id: "AZnzlk1XvdvUeBnXmlld", name: "Domi", gender: "Female", tone: "Confident", color: "#ffb347" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", gender: "Male", tone: "Deep narrator", color: "#9d8cff" },
  { id: "ErXwobaYiN019PkySvjV", name: "Antoni", gender: "Male", tone: "Friendly", color: "#4be3a4" },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", gender: "Male", tone: "Energetic", color: "#ff6b5e" },
  { id: "VR6AewLTigWG4xSOukaG", name: "Arnold", gender: "Male", tone: "Gravelly", color: "#c9cbd0" },
]

export function getVoice(id: string) {
  return VOICES.find((voice) => voice.id === id)
}
