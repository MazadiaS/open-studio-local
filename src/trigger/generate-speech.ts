import { generateSpeech } from "ai"
import { AbortTaskRunError, task } from "@trigger.dev/sdk"

import {
  completeGeneration,
  loadGeneration,
  reportStep,
  settleFailure,
  type GenerationPayload,
} from "@/src/trigger/shared"

/** Text to Speech: reads the script in the chosen voice and stores the audio. */
export const generateSpeechTask = task({
  id: "generate-speech",
  // A retry would bill the provider for the script twice.
  retry: { maxAttempts: 1 },
  onFailure: settleFailure,
  run: async ({ generationId }: GenerationPayload) => {
    const row = await loadGeneration(generationId)
    const settings = row.settings
    if (settings.kind !== "audio") {
      throw new AbortTaskRunError("Not a voiceover.")
    }

    reportStep("Recording your voiceover")
    const { audio } = await generateSpeech({
      model: settings.model,
      text: settings.prompt,
      voice: settings.voice,
    })

    reportStep("Saving")
    return completeGeneration(row, [
      { body: audio.uint8Array, contentType: audio.mediaType },
    ])
  },
})
