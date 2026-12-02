import {
  experimental_getVideoStatus as getVideoStatus,
  experimental_startVideo as startVideo,
} from "ai"
import {
  AbortTaskRunError,
  logger,
  runs,
  schemaTask,
  wait,
} from "@trigger.dev/sdk"

import { RESOLUTIONS, VIDEO_MODEL, parseVideoSettings } from "@/lib/video-model"

/** Long enough that the run is suspended (and unbilled) between checks. */
const POLL_INTERVAL_SECONDS = 10
/** Wall-clock limit on one generation, waits included. */
const TIMEOUT_MS = 30 * 60 * 1000
/** Finished generations one user may have in any 24 hours. */
const DAILY_LIMIT = 10

/**
 * Generates one video on AI Gateway: starts the job, then checks on it until
 * the provider reports a result. Resolves with the provider-hosted URL, which
 * expires, so it is not a permanent home for the video.
 *
 * Runs must be triggered with the user's id as `concurrencyKey` and as a tag:
 * the key makes a user's runs go one at a time, which is what lets the daily
 * limit below be checked without racing, and the tag is how they are counted.
 */
export const generateVideoTask = schemaTask({
  id: "generate-video",
  schema: (payload: unknown) => {
    const settings = parseVideoSettings(payload)
    const userId = (payload as { userId?: unknown } | null)?.userId
    if (!settings || typeof userId !== "string" || !userId) {
      throw new Error("Invalid video generation request.")
    }
    return { ...settings, userId }
  },
  concurrency: { perKey: 1 },
  // A retry would start, and bill for, a second generation.
  retry: { maxAttempts: 1 },
  run: async ({ userId, ...settings }) => {
    const finished = await runs.list({
      taskIdentifier: "generate-video",
      tag: userId,
      status: "COMPLETED",
      from: Date.now() - 24 * 60 * 60 * 1000,
      limit: DAILY_LIMIT,
    })
    if (finished.data.length >= DAILY_LIMIT) {
      throw new AbortTaskRunError(
        `You have reached the limit of ${DAILY_LIMIT} videos in 24 hours. Try again later.`
      )
    }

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
