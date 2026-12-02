import {
  experimental_getVideoStatus as getVideoStatus,
  experimental_startVideo as startVideo,
} from "ai"
import { AbortTaskRunError, logger, schemaTask, wait } from "@trigger.dev/sdk"

import { RESOLUTIONS, VIDEO_MODEL, parseVideoSettings } from "@/lib/video-model"

/** Long enough that the run is suspended (and unbilled) between checks. */
const POLL_INTERVAL_SECONDS = 10
/** Wall-clock limit on one generation, waits included. */
const TIMEOUT_MS = 30 * 60 * 1000

/**
 * Generates one video on AI Gateway: starts the job, then checks on it until
 * the provider reports a result. Resolves with the provider-hosted URL, which
 * expires, so it is not a permanent home for the video.
 */
export const generateVideoTask = schemaTask({
  id: "generate-video",
  schema: (payload: unknown) => {
    const settings = parseVideoSettings(payload)
    if (!settings) throw new Error("Invalid video settings.")
    return settings
  },
  // A retry would start, and bill for, a second generation.
  retry: { maxAttempts: 1 },
  run: async (settings) => {
    const { operation } = await startVideo({
      model: VIDEO_MODEL,
      prompt: settings.prompt,
      duration: settings.duration,
      aspectRatio: settings.aspectRatio,
      resolution: RESOLUTIONS[settings.resolution],
      generateAudio: settings.audio,
    })
    logger.info("Video generation started", { operation })

    const deadline = Date.now() + TIMEOUT_MS

    while (Date.now() < deadline) {
      await wait.for({ seconds: POLL_INTERVAL_SECONDS })

      let result: Awaited<ReturnType<typeof getVideoStatus>>
      try {
        result = await getVideoStatus(VIDEO_MODEL, { operation })
      } catch (error) {
        // A failed check is retried on the next tick rather than failing the run.
        logger.warn("Video status check failed", { error })
        continue
      }

      if (result.status === "pending") continue

      if (result.status === "error") {
        throw new AbortTaskRunError(result.error)
      }

      const video = result.videos[0]
      const url =
        video?.type === "url"
          ? video.url
          : video?.type === "base64"
            ? `data:${video.mediaType};base64,${video.data}`
            : null

      if (!url) {
        throw new AbortTaskRunError(
          "The generation finished without a playable video."
        )
      }

      return { url }
    }

    throw new AbortTaskRunError("The generation timed out.")
  },
})
