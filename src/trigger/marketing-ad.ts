import { generateText } from "ai"
import { AbortTaskRunError, task } from "@trigger.dev/sdk"
import { log } from "./log"

import { DIRECTOR_MODEL, MARKETING_MODEL, RESOLUTIONS } from "@/lib/catalog"
import type { MarketingSettings } from "@/lib/generation"
import { MARKETING_STEPS, getAdFormat, type AdFormat } from "@/lib/studios"
import {
  completeGeneration,
  generateVideo,
  loadGeneration,
  referenceUrl,
  reportStep,
  settleFailure,
  type GenerationPayload,
} from "@/src/trigger/shared"

/** What the model is told when the director step cannot be used. */
function fallbackDirection(settings: MarketingSettings, format: AdFormat) {
  return `${format.direction} The product is exactly the one in the reference images: same shape, colours, label and logo. ${settings.prompt}`.trim()
}

/**
 * Step one: a vision model looks at the product photos and writes the ad for
 * the chosen format, so the video model is told what the product is and how
 * it must look instead of guessing from the images alone.
 */
async function writeAd(
  settings: MarketingSettings,
  format: AdFormat,
  productUrls: string[]
) {
  try {
    const { text } = await generateText({
      model: DIRECTOR_MODEL,
      instructions: `You direct a video model that makes ${settings.duration}-second product ads in ${settings.aspectRatio}. You are given photos of the product, the ad format and an optional brief. ${format.direction} Write one instruction of at most 120 words for the video model. Say what the product is and describe its shape, colours and label so it stays exactly as photographed (refer to the photos as "the reference image(s)"). Then describe the ad beat by beat, with sound, for this format. Do not invent claims, prices or on-screen text. Reply with the instruction only.`,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: settings.prompt
                ? `Brief: ${settings.prompt}`
                : "No brief: build the ad from the product and the format.",
            },
            ...productUrls.map((url) => ({
              type: "image" as const,
              image: new URL(url),
            })),
          ],
        },
      ],
    })
    return text.trim() || fallbackDirection(settings, format)
  } catch (error) {
    log.warn("Writing the ad failed, using the template", { error })
    return fallbackDirection(settings, format)
  }
}

/**
 * Marketing Studio: product photos become a video ad in one of the formats.
 * A director model studies the photos and writes the ad, then the video
 * model generates it with the photos as references.
 */
export const marketingAdTask = task({
  id: "marketing-ad",
  // A retry would start, and bill the provider for, a second generation.
  retry: { maxAttempts: 1 },
  onFailure: settleFailure,
  run: async ({ generationId }: GenerationPayload) => {
    const row = await loadGeneration(generationId)
    const settings = row.settings
    if (settings.kind !== "marketing") {
      throw new AbortTaskRunError("Not an ad.")
    }

    const format = getAdFormat(settings.format)!

    reportStep(MARKETING_STEPS[0])
    const productUrls = await Promise.all(settings.products.map(referenceUrl))
    const direction = await writeAd(settings, format, productUrls)
    log.info("Ad written", { direction })

    reportStep(MARKETING_STEPS[1])
    const video = await generateVideo({
      model: MARKETING_MODEL.id,
      prompt: direction,
      inputReferences: productUrls,
      duration: settings.duration,
      aspectRatio: settings.aspectRatio,
      resolution: RESOLUTIONS[settings.resolution],
      generateAudio: true,
    })

    reportStep(MARKETING_STEPS[2])
    return completeGeneration(row, [video])
  },
})
