/**
 * Every model the studio offers, with what it accepts and what it costs.
 *
 * Capabilities and prices come from the AI Gateway model list
 * (https://ai-gateway.vercel.sh/v1/models). Prices are the provider's list
 * price in USD; credits add our margin on top, see `toCredits`.
 */

/** What one credit sells for, in USD. Plans are priced close to this. */
export const CREDIT_USD = 0.01
/** Markup over provider cost. */
export const MARGIN = 1.3

/** Provider cost plus margin, in whole credits. Nothing is free. */
export function toCredits(usd: number) {
  return Math.max(1, Math.ceil((usd * MARGIN) / CREDIT_USD))
}

/** "1 credit", "1,250 credits". */
export function formatCredits(credits: number) {
  return `${credits.toLocaleString()} ${credits === 1 ? "credit" : "credits"}`
}

// ---------------------------------------------------------------- video

export const RESOLUTIONS = {
  "480p": "864x480",
  "720p": "1280x720",
  "1080p": "1920x1080",
} as const

export type Resolution = keyof typeof RESOLUTIONS

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"] as const
export type AspectRatio = (typeof ASPECT_RATIOS)[number]

export type VideoModel = {
  /** AI Gateway model string. */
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
  usdPerSecond: (resolution: Resolution, audio: boolean) => number
}

export const VIDEO_MODELS: readonly VideoModel[] = [
  {
    id: "bytedance/seedance-2.5",
    name: "Seedance 2.5",
    vendor: "ByteDance",
    description: "30-second storytelling with native audio",
    durations: [5, 10, 15, 30],
    aspectRatios: ASPECT_RATIOS,
    resolutions: ["480p", "720p", "1080p"],
    frames: "start-and-end",
    adaptiveRatio: true,
    // Seedance bills per token; these are the per-second equivalents.
    usdPerSecond: (resolution) =>
      ({ "480p": 0.103, "720p": 0.231, "1080p": 0.569 })[resolution],
  },
  {
    id: "google/veo-3.1-fast-generate-001",
    name: "Veo 3.1 Fast",
    vendor: "Google",
    description: "Sharp, physical motion in short clips",
    durations: [4, 6, 8],
    aspectRatios: ["16:9", "9:16"],
    resolutions: ["720p", "1080p"],
    frames: "start-and-end",
    adaptiveRatio: false,
    usdPerSecond: (_resolution, audio) => (audio ? 0.15 : 0.1),
  },
  {
    id: "alibaba/wan-v3.0-video",
    name: "Wan 3.0",
    vendor: "Alibaba",
    description: "The cheapest way to try an idea",
    durations: [5, 10, 15],
    aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4"],
    resolutions: ["480p", "720p", "1080p"],
    frames: "start-and-end",
    adaptiveRatio: true,
    usdPerSecond: (resolution) =>
      ({ "480p": 0.05, "720p": 0.1, "1080p": 0.2 })[resolution],
  },
  {
    id: "spacexai/grok-imagine-video-1.5",
    name: "Grok Imagine 1.5",
    vendor: "SpaceXAI",
    description: "Stylised clips from a prompt or image",
    durations: [5, 10, 15],
    aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4"],
    resolutions: ["480p", "720p", "1080p"],
    frames: "start",
    adaptiveRatio: false,
    usdPerSecond: (resolution) =>
      ({ "480p": 0.08, "720p": 0.14, "1080p": 0.25 })[resolution],
  },
]

export function getVideoModel(id: string) {
  return VIDEO_MODELS.find((model) => model.id === id)
}

// ----------------------------------------------------------- video edit

/** The model behind Edit Video: it takes a clip and images as references. */
export const EDIT_MODEL = VIDEO_MODELS[0]
/** The model that turns the user's intent into a shot-by-shot direction. */
export const DIRECTOR_MODEL = "google/gemini-3.8-flash"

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

/** Seedance behind Cinema Studio: long clips, both frames, native audio. */
export const CINEMA_MODEL = VIDEO_MODELS[0]
/** Marketing Studio needs a model that takes product images as references. */
export const MARKETING_MODEL = VIDEO_MODELS[0]
/** Ads are short: the lengths Marketing Studio offers. */
export const MARKETING_DURATIONS = [5, 10, 15] as const
/** The models that speak: they generate a voice with the picture. */
export const LIPSYNC_MODELS: readonly VideoModel[] = [VIDEO_MODELS[1], VIDEO_MODELS[0]]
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
