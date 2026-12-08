import { generateText } from "ai"
import { AbortTaskRunError, task } from "@trigger.dev/sdk"
import { log } from "./log"

import { CINEMA_MODEL, DIRECTOR_MODEL, RESOLUTIONS } from "@/lib/catalog"
import type { CinemaSettings } from "@/lib/generation"
import {
  CINEMA_APERTURES,
  CINEMA_CAMERAS,
  CINEMA_FOCALS,
  CINEMA_GENRES,
  CINEMA_LENSES,
  CINEMA_LIGHTING,
  CINEMA_MOVEMENTS,
  CINEMA_STEPS,
  findChoice,
} from "@/lib/studios"
import {
  completeGeneration,
  generateVideo,
  loadGeneration,
  referenceUrl,
  reportStep,
  settleFailure,
  type GenerationPayload,
} from "@/src/trigger/shared"

/** The rig as lines of direction, leaving out whatever was left on Auto. */
function rig(settings: CinemaSettings) {
  return [
    findChoice(CINEMA_GENRES, settings.genre),
    findChoice(CINEMA_CAMERAS, settings.camera),
    findChoice(CINEMA_LENSES, settings.lens),
    findChoice(CINEMA_FOCALS, settings.focal),
    findChoice(CINEMA_APERTURES, settings.aperture),
    findChoice(CINEMA_MOVEMENTS, settings.movement),
    findChoice(CINEMA_LIGHTING, settings.lighting),
  ].flatMap((choice) => (choice?.direction ? [choice.direction] : []))
}

/**
 * Step one: a director model folds the scene and the rig into one shot
 * description. The shot is already paid for, so if this fails the scene is
 * used as written, with the rig listed under it.
 */
async function writeShot(settings: CinemaSettings, directions: string[]) {
  const fallback = [settings.prompt, ...directions].join("\n\n")

  try {
    const { text } = await generateText({
      model: DIRECTOR_MODEL,
      instructions:
        "You are a cinematographer writing the prompt for a text-to-video model. You are given a scene and the rig chosen for it. Write one shot description of at most 110 words that stages the scene with exactly that rig: name the camera format, lens, focal length, aperture, camera movement and lighting that were chosen, and let the genre set pacing and mood. Decide yourself whatever was not chosen. Keep every detail of the scene. Reply with the shot description only.",
      prompt: `Scene: ${settings.prompt}\n\nRig:\n${directions.map((line) => `- ${line}`).join("\n")}`,
    })
    return text.trim() || fallback
  } catch (error) {
    log.warn("Writing the shot failed, using the scene as written", { error })
    return fallback
  }
}

/**
 * Cinema Studio: a scene shot on a chosen camera, lens, movement and light.
 * The route handler has already charged for it and created the row; this
 * writes the shot, generates it, stores it and records how the run ended.
 */
export const cinemaShotTask = task({
  id: "cinema-shot",
  // A retry would start, and bill the provider for, a second generation.
  retry: { maxAttempts: 1 },
  onFailure: settleFailure,
  run: async ({ generationId }: GenerationPayload) => {
    const row = await loadGeneration(generationId)
    const settings = row.settings
    if (settings.kind !== "cinema") {
      throw new AbortTaskRunError("Not a cinema shot.")
    }

    reportStep(CINEMA_STEPS[0])
    const text = await writeShot(settings, rig(settings))
    log.info("Shot written", { text })

    reportStep(CINEMA_STEPS[1])
    const startFrame = settings.startFrame
      ? await referenceUrl(settings.startFrame)
      : undefined

    const video = await generateVideo({
      model: CINEMA_MODEL.id,
      duration: settings.duration,
      resolution: RESOLUTIONS[settings.resolution],
      generateAudio: settings.audio,
      // With a start frame the shot takes its shape from it.
      aspectRatio: startFrame ? "adaptive" : settings.aspectRatio,
      prompt: startFrame ? { image: startFrame, text } : text,
    })

    reportStep(CINEMA_STEPS[2])
    return completeGeneration(row, [video])
  },
})
