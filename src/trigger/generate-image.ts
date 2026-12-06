import { generateImage } from "ai"
import { AbortTaskRunError, task } from "@trigger.dev/sdk"

import {
  completeGeneration,
  loadGeneration,
  referenceUrl,
  reportStep,
  settleFailure,
  type GenerationPayload,
} from "@/src/trigger/shared"

async function readReference(key: string) {
  const response = await fetch(await referenceUrl(key))
  if (!response.ok) {
    throw new AbortTaskRunError("A reference image could not be read.")
  }
  return new Uint8Array(await response.arrayBuffer())
}

/**
 * Create Image: text to image, or an edit when reference images are attached.
 * Generates the whole batch in one call and stores each image.
 */
export const generateImageTask = task({
  id: "generate-image",
  // A retry would bill the provider for a second batch.
  retry: { maxAttempts: 1 },
  onFailure: settleFailure,
  run: async ({ generationId }: GenerationPayload) => {
    const row = await loadGeneration(generationId)
    const settings = row.settings
    if (settings.kind !== "image") {
      throw new AbortTaskRunError("Not an image generation.")
    }

    reportStep("Generating your images")
    const references = await Promise.all(settings.references.map(readReference))

    const { images } = await generateImage({
      model: settings.model,
      prompt:
        references.length > 0
          ? { images: references, text: settings.prompt }
          : settings.prompt,
      n: settings.count,
      aspectRatio: settings.aspectRatio,
    })

    reportStep("Saving")
    return completeGeneration(
      row,
      images.map((image) => ({
        body: image.uint8Array,
        contentType: image.mediaType,
      }))
    )
  },
})
