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

import { and, eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { deleteVideo, putVideo, videoKey } from "@/lib/storage"
import { RESOLUTIONS, VIDEO_MODEL, parseVideoSettings } from "@/lib/video-model"

/** Long enough that the run is suspended (and unbilled) between checks. */
const POLL_INTERVAL_SECONDS = 10
/** Wall-clock limit on one generation, waits included. */
const TIMEOUT_MS = 30 * 60 * 1000
/** Finished generations one user may have in any 24 hours. */
const DAILY_LIMIT = 10

type ProviderVideo =
  | { type: "url"; url: string }
  | { type: "base64"; data: string; mediaType: string }

/** Reads the finished video into memory, whichever way the provider sent it. */
async function readVideo(video: ProviderVideo) {
  if (video.type === "base64") {
    return {
      body: Buffer.from(video.data, "base64") as Uint8Array,
      contentType: video.mediaType,
    }
  }

  const response = await fetch(video.url)
  if (!response.ok) {
    throw new Error(`Downloading the video failed with ${response.status}.`)
  }
  return {
    body: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "video/mp4",
  }
}

/**
 * Copies the video out of the provider, whose link expires, into our bucket.
 * The generation is already paid for by now, so this tries a few times.
 */
async function storeVideo(key: string, video: ProviderVideo) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { body, contentType } = await readVideo(video)
      await putVideo(key, body, contentType)
      return
    } catch (error) {
      if (attempt === 3) throw error
      logger.warn("Storing the video failed, retrying", { error, attempt })
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000))
    }
  }
}

/**
 * Generates one video on AI Gateway: starts the job, then checks on it until
 * the provider reports a result. The provider-hosted URL expires, so the video
 * is copied into the bucket and the `generations` row, which the caller
 * creates beforehand, is updated with how the run ended.
 *
 * Runs must be triggered with the user's id as `concurrencyKey` and as a tag:
 * the key makes a user's runs go one at a time, which is what lets the daily
 * limit below be checked without racing, and the tag is how they are counted.
 */
export const generateVideoTask = schemaTask({
  id: "generate-video",
  schema: (payload: unknown) => {
    const settings = parseVideoSettings(payload)
    const { userId, generationId } = (payload ?? {}) as Record<string, unknown>
    if (
      !settings ||
      typeof userId !== "string" ||
      !userId ||
      typeof generationId !== "string" ||
      !generationId
    ) {
      throw new Error("Invalid video generation request.")
    }
    return { ...settings, userId, generationId }
  },
  concurrency: { perKey: 1 },
  // A retry would start, and bill for, a second generation.
  retry: { maxAttempts: 1 },
  onFailure: async ({ payload, error }) => {
    await getDb()
      .update(schema.generations)
      .set({
        status: "error",
        error:
          error instanceof Error ? error.message : "The generation failed.",
        completedAt: new Date(),
      })
      .where(
        and(
          eq(schema.generations.id, payload.generationId),
          eq(schema.generations.status, "pending")
        )
      )
  },
  run: async ({ userId, generationId, ...settings }) => {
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

      if (video?.type !== "url" && video?.type !== "base64") {
        throw new AbortTaskRunError(
          "The generation finished without a playable video."
        )
      }

      const storageKey = videoKey(userId, generationId)
      await storeVideo(storageKey, video)

      const updated = await getDb()
        .update(schema.generations)
        .set({ status: "completed", storageKey, completedAt: new Date() })
        .where(eq(schema.generations.id, generationId))
        .returning({ id: schema.generations.id })

      // The user removed the generation while it was running.
      if (updated.length === 0) await deleteVideo(storageKey)

      return { generationId }
    }

    throw new AbortTaskRunError("The generation timed out.")
  },
})
