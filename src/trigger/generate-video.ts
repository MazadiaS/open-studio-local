import { generateText } from "ai"
import { AbortTaskRunError, task } from "@trigger.dev/sdk"
import { log } from "./log"

import {
  DIRECTOR_MODEL,
  RESOLUTIONS,
  getVideoModel,
  type AspectRatio,
} from "@/lib/catalog"
import { getPreset } from "@/lib/presets"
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
 * Rewrites a short idea into a fuller shot description. The generation is
 * already paid for, so if this fails the member's own prompt is used.
 */
async function enhance(prompt: string) {
  try {
    const { text } = await generateText({
      model: DIRECTOR_MODEL,
      instructions:
        "You write prompts for a text-to-video model. Rewrite the user's idea as one vivid paragraph of at most 90 words: subject, action, setting, light, lens and mood. Keep every detail the user gave. Do not add camera movement. Reply with the prompt only.",
      prompt,
    })
    return text.trim() || prompt
  } catch (error) {
    log.warn("Enhancing the prompt failed, using it as written", { error })
    return prompt
  }
}

/** Width and height of a PNG or JPEG, read from its header. */
function imageSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // PNG: the IHDR chunk follows the 8-byte signature.
  if (view.getUint32(0) === 0x89504e47) {
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }
  // JPEG: walk the segments to the frame header (SOF0 to SOF3).
  let offset = 2
  for (;;) {
    const marker = view.getUint16(offset)
    if (marker >= 0xffc0 && marker <= 0xffc3) {
      return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) }
    }
    offset += 2 + view.getUint16(offset + 2)
  }
}

/** The ratio a model offers that is closest to the start frame's shape. */
async function frameRatio(url: string, ratios: readonly AspectRatio[]) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new AbortTaskRunError("The start frame could not be read.")
  }
  const { width, height } = imageSize(new Uint8Array(await response.arrayBuffer()))
  const distance = (ratio: AspectRatio) => {
    const [w, h] = ratio.split(":").map(Number)
    return Math.abs(Math.log(w / h / (width / height)))
  }
  return ratios.reduce((best, ratio) => (distance(ratio) < distance(best) ? ratio : best))
}

/**
 * Create Video: text to video, or image to video when frames are pinned.
 * The route handler has already charged for it and created the row; this
 * generates the clip, stores it and records how the run ended.
 */
export const generateVideoTask = task({
  id: "generate-video",
  // A retry would start, and bill the provider for, a second generation.
  retry: { maxAttempts: 1 },
  onFailure: settleFailure,
  run: async ({ generationId }: GenerationPayload) => {
    const row = await loadGeneration(generationId)
    const settings = row.settings
    if (settings.kind !== "video") {
      throw new AbortTaskRunError("Not a video generation.")
    }

    const model = getVideoModel(settings.model)!
    const direction = getPreset(settings.preset)?.direction

    let text = settings.prompt
    if (settings.enhance) {
      reportStep("Enhancing your prompt")
      text = await enhance(text)
    }
    if (direction) text = `${text}\n\n${direction}`

    reportStep("Generating your video")
    const [startFrame, endFrame] = await Promise.all([
      settings.startFrame && referenceUrl(settings.startFrame),
      settings.endFrame && referenceUrl(settings.endFrame),
    ])

    const video = await generateVideo({
      model: model.id,
      duration: settings.duration,
      resolution: RESOLUTIONS[settings.resolution],
      generateAudio: settings.audio,
      // With a start frame, the video keeps its shape: models that can take
      // the ratio from it do, and the others get the closest one they offer.
      aspectRatio: !startFrame
        ? settings.aspectRatio
        : model.adaptiveRatio
          ? "adaptive"
          : await frameRatio(startFrame, model.aspectRatios),
      ...(startFrame && endFrame
        ? {
            prompt: text,
            frameImages: [
              { image: startFrame, frameType: "first_frame" as const },
              { image: endFrame, frameType: "last_frame" as const },
            ],
          }
        : startFrame
          ? { prompt: { image: startFrame, text } }
          : { prompt: text }),
    })

    reportStep("Saving")
    return completeGeneration(row, [video])
  },
})
