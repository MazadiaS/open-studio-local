import { AbortTaskRunError, task } from "@trigger.dev/sdk"

import { RESOLUTIONS, getLipsyncModel } from "@/lib/catalog"
import type { LipsyncSettings } from "@/lib/generation"
import { LIPSYNC_DELIVERIES, LIPSYNC_VOICES, findChoice } from "@/lib/studios"
import {
  completeGeneration,
  generateVideo,
  loadGeneration,
  referenceUrl,
  reportStep,
  settleFailure,
  type GenerationPayload,
} from "@/src/trigger/shared"

/**
 * The performance, as the video model is told it. The line is quoted so the
 * model speaks it instead of acting it out.
 */
function direction(settings: LipsyncSettings) {
  const voice = findChoice(LIPSYNC_VOICES, settings.voice)!
  const delivery = findChoice(LIPSYNC_DELIVERIES, settings.delivery)!
  const line = settings.prompt.replaceAll('"', "'")

  return `The person in the image looks into the camera and says, in ${voice.direction}, ${delivery.direction}: "${line}" Their lips match every word. Natural blinking, small head movements and a fitting expression. The face, clothing and background stay exactly as in the image. Locked-off camera, one take, no cuts, no captions, no music.`
}

/**
 * Lipsync Studio: a portrait speaks a line. A model with native audio
 * animates the image and voices the line in one pass, so the mouth and the
 * sound cannot drift apart.
 */
export const lipsyncVideoTask = task({
  id: "lipsync-video",
  // A retry would start, and bill the provider for, a second generation.
  retry: { maxAttempts: 1 },
  onFailure: settleFailure,
  run: async ({ generationId }: GenerationPayload) => {
    const row = await loadGeneration(generationId)
    const settings = row.settings
    if (settings.kind !== "lipsync") {
      throw new AbortTaskRunError("Not a lipsync video.")
    }

    const model = getLipsyncModel(settings.model)!

    reportStep("Generating the performance")
    const portrait = await referenceUrl(settings.portrait)
    const video = await generateVideo({
      model: model.id,
      prompt: { image: portrait, text: direction(settings) },
      duration: settings.duration,
      resolution: RESOLUTIONS[settings.resolution],
      generateAudio: true,
      // Models that can take the shape of the portrait must.
      aspectRatio: model.adaptiveRatio ? "adaptive" : settings.aspectRatio,
    })

    reportStep("Saving")
    return completeGeneration(row, [video])
  },
})
