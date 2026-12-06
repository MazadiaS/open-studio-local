import {
  EDIT_CLIP_SECONDS,
  EDIT_MAX_REFERENCES,
  EDIT_MODEL,
  EDIT_MODES,
  IMAGE_ASPECT_RATIOS,
  IMAGE_MAX_COUNT,
  RESOLUTIONS,
  SPEECH_MAX_CHARS,
  getImageModel,
  getSpeechModel,
  getVideoModel,
  getVoice,
  toCredits,
  type AspectRatio,
  type EditMode,
  type ImageAspectRatio,
  type Resolution,
} from "@/lib/catalog"
import { getPreset } from "@/lib/presets"

export const GENERATION_KINDS = ["video", "video-edit", "image", "audio"] as const
export type GenerationKind = (typeof GENERATION_KINDS)[number]

export type VideoSettings = {
  kind: "video"
  prompt: string
  model: string
  preset: string
  duration: number
  aspectRatio: AspectRatio
  resolution: Resolution
  audio: boolean
  /** Rewrite the prompt into a fuller shot description before generating. */
  enhance: boolean
  /** Upload keys of the pinned frames. */
  startFrame?: string
  endFrame?: string
}

export type VideoEditSettings = {
  kind: "video-edit"
  mode: EditMode
  prompt: string
  /** Upload key of the clip to work from, and its length in seconds. */
  clip: string
  clipDuration: number
  /** Upload keys of the characters and objects to bring in. */
  references: string[]
  resolution: Resolution
}

export type ImageSettings = {
  kind: "image"
  prompt: string
  model: string
  aspectRatio: ImageAspectRatio
  count: number
  references: string[]
}

export type AudioSettings = {
  kind: "audio"
  /** The script to speak. */
  prompt: string
  model: string
  voice: string
}

export type GenerationSettings =
  | VideoSettings
  | VideoEditSettings
  | ImageSettings
  | AudioSettings

/** A generation as the browser sees it, served by `/api/generations`. */
export type Job = {
  id: string
  /** Clerk id of the member who started it. */
  userId: string
  settings: GenerationSettings
  credits: number
  createdAt: number
  status: "pending" | "completed" | "error"
  /** Permanent links to the stored results, set once the job has completed. */
  outputs: { url: string; contentType: string }[]
  error?: string
  /** While pending: the Trigger.dev run doing the work… */
  runId?: string
  /** …and a token that lets this browser read that run, and nothing else. */
  publicAccessToken?: string
}

/** Seconds an edit is billed for: the clip's length, in whole seconds. */
export function editDuration(clipDuration: number) {
  return Math.min(
    EDIT_CLIP_SECONDS.max,
    Math.max(EDIT_CLIP_SECONDS.min, Math.round(clipDuration))
  )
}

/**
 * Provider cost of a generation in USD, from list prices. Pinned to the
 * request, so it can be shown before generating and charged when it starts.
 */
export function estimateUsd(settings: GenerationSettings) {
  switch (settings.kind) {
    case "video": {
      const model = getVideoModel(settings.model)!
      return (
        settings.duration * model.usdPerSecond(settings.resolution, settings.audio)
      )
    }
    case "video-edit":
      // The clip is billed as input too, at a lower rate: about 1.2x a plain
      // generation of the same length. One cent covers the direction step.
      return (
        editDuration(settings.clipDuration) *
          EDIT_MODEL.usdPerSecond(settings.resolution, true) *
          1.2 +
        0.01
      )
    case "image":
      return settings.count * getImageModel(settings.model)!.usdPerImage
    case "audio":
      return settings.prompt.length * getSpeechModel(settings.model)!.usdPerChar
  }
}

export function creditCost(settings: GenerationSettings) {
  return toCredits(estimateUsd(settings))
}

type Body = Record<string, unknown>

function text(value: unknown, max: number) {
  return typeof value === "string" && value.length <= max ? value.trim() : null
}

/**
 * Validates an untrusted request body. Returns null when it is malformed.
 * Upload keys must sit under `uploadPrefix`, so one organization cannot
 * reference another's files.
 */
export function parseGenerationSettings(
  body: unknown,
  uploadPrefix: string
): GenerationSettings | null {
  if (typeof body !== "object" || body === null) return null
  const input = body as Body

  const upload = (value: unknown) =>
    typeof value === "string" &&
    value.startsWith(uploadPrefix) &&
    !value.includes("..")
      ? value
      : null
  const uploads = (value: unknown, max: number) => {
    if (!Array.isArray(value) || value.length > max) return null
    const keys = value.map(upload)
    return keys.every((key) => key !== null) ? (keys as string[]) : null
  }

  switch (input.kind) {
    case "video": {
      const prompt = text(input.prompt, 4000)
      const model = getVideoModel(String(input.model))
      const preset = getPreset(String(input.preset))
      const { duration, aspectRatio, resolution, audio, enhance } = input
      if (!prompt || !model || !preset) return null
      if (!model.durations.includes(duration as number)) return null
      if (!model.aspectRatios.includes(aspectRatio as AspectRatio)) return null
      if (!model.resolutions.includes(resolution as Resolution)) return null
      if (typeof audio !== "boolean" || typeof enhance !== "boolean") return null

      const startFrame = input.startFrame ? upload(input.startFrame) : undefined
      const endFrame = input.endFrame ? upload(input.endFrame) : undefined
      if (startFrame === null || endFrame === null) return null
      // An end frame needs a start frame, and a model that takes both.
      if (endFrame && (!startFrame || model.frames !== "start-and-end")) return null

      return {
        kind: "video",
        prompt,
        model: model.id,
        preset: preset.slug,
        duration: duration as number,
        aspectRatio: aspectRatio as AspectRatio,
        resolution: resolution as Resolution,
        audio,
        enhance,
        startFrame,
        endFrame,
      }
    }

    case "video-edit": {
      const prompt = text(input.prompt, 4000)
      const clip = upload(input.clip)
      const references = uploads(input.references, EDIT_MAX_REFERENCES)
      const { mode, clipDuration, resolution } = input
      if (prompt === null || !clip || !references) return null
      if (!EDIT_MODES.some((candidate) => candidate.id === mode)) return null
      if (typeof resolution !== "string" || !(resolution in RESOLUTIONS)) return null
      if (
        typeof clipDuration !== "number" ||
        !(clipDuration >= EDIT_CLIP_SECONDS.min - 0.5) ||
        !(clipDuration <= EDIT_CLIP_SECONDS.max + 0.5)
      ) {
        return null
      }
      // There has to be something to change the clip into.
      if (!prompt && references.length === 0) return null

      return {
        kind: "video-edit",
        mode: mode as EditMode,
        prompt,
        clip,
        clipDuration,
        references,
        resolution: resolution as Resolution,
      }
    }

    case "image": {
      const prompt = text(input.prompt, 4000)
      const model = getImageModel(String(input.model))
      const { aspectRatio, count } = input
      if (!prompt || !model) return null
      if (!IMAGE_ASPECT_RATIOS.includes(aspectRatio as ImageAspectRatio)) return null
      if (!Number.isInteger(count) || (count as number) < 1) return null
      if ((count as number) > IMAGE_MAX_COUNT) return null
      const references = uploads(input.references ?? [], model.maxReferences)
      if (!references) return null

      return {
        kind: "image",
        prompt,
        model: model.id,
        aspectRatio: aspectRatio as ImageAspectRatio,
        count: count as number,
        references,
      }
    }

    case "audio": {
      const prompt = text(input.prompt, SPEECH_MAX_CHARS)
      const model = getSpeechModel(String(input.model))
      const voice = getVoice(String(input.voice))
      if (!prompt || !model || !voice) return null

      return { kind: "audio", prompt, model: model.id, voice: voice.id }
    }

    default:
      return null
  }
}

/** The Trigger.dev task that runs each kind of generation. */
export const TASK_IDS = {
  video: "generate-video",
  "video-edit": "edit-video",
  image: "generate-image",
  audio: "generate-speech",
} as const satisfies Record<GenerationKind, string>
