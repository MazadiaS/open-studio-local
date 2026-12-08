import {
  experimental_getVideoStatus as getVideoStatus,
  experimental_startVideo as startVideo,
} from "ai"
import { AbortTaskRunError, metadata, wait } from "@trigger.dev/sdk"
import { log } from "./log"
import { and, eq, isNull } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import type { GenerationRow, StoredOutput } from "@/lib/db/schema"
import { failGeneration } from "@/lib/generations"
import { deleteObject, outputKey, putObject, signUrl } from "@/lib/storage"

/** Every generation task is triggered with just the row to work on. */
export type GenerationPayload = { generationId: string }

/** Long enough that the run is suspended (and unbilled) between checks. */
const POLL_INTERVAL_SECONDS = 10
/** Wall-clock limit on one video, waits included. */
const VIDEO_TIMEOUT_MS = 30 * 60 * 1000
/** Provider links to our references must outlive the longest generation. */
const REFERENCE_LINK_TTL = 2 * 60 * 60

export async function loadGeneration(id: string) {
  const [row] = await getDb()
    .select()
    .from(schema.generations)
    .where(eq(schema.generations.id, id))

  // The member removed it before the run started. Stopping here fails the
  // run, which refunds a row that was kept and does nothing for one that was not.
  if (!row || row.removedAt) {
    throw new AbortTaskRunError("The generation was removed.")
  }
  return row
}

/** Tells the browser, through run metadata, which step the run is on. */
export function reportStep(step: string) {
  metadata.set("step", step)
}

/** A link a model provider can fetch one of our stored references from. */
export function referenceUrl(key: string) {
  return signUrl(key, { expiresIn: REFERENCE_LINK_TTL })
}

/** Shared `onFailure`: record the error and give the credits back. */
export async function settleFailure({
  payload,
  error,
}: {
  payload: GenerationPayload
  error: unknown
}) {
  await failGeneration(
    payload.generationId,
    error instanceof Error ? error.message : "The generation failed."
  )
}

export type GeneratedFile = { body: Uint8Array; contentType: string }

/**
 * Copies the results into the bucket and marks the generation completed. The
 * generation is already paid for by now, so each upload tries a few times.
 */
export async function completeGeneration(row: GenerationRow, files: GeneratedFile[]) {
  const outputs: StoredOutput[] = files.map((file, index) => ({
    key: outputKey(row.orgId, row.id, index, file.contentType),
    contentType: file.contentType,
  }))
  // Nothing points at the files until the row does, so they are removed here
  // whenever the row will not: a failed batch, or a removed generation.
  const discard = () =>
    Promise.all(
      outputs.map((output) =>
        deleteObject(output.key).catch((error) =>
          log.error("Failed to delete a stored result", { key: output.key, error })
        )
      )
    )

  try {
    for (const [index, file] of files.entries()) {
      for (let attempt = 1; ; attempt++) {
        try {
          await putObject(outputs[index].key, file.body, file.contentType)
          break
        } catch (error) {
          if (attempt === 3) throw error
          log.warn("Storing a result failed, retrying", { error, attempt })
          await new Promise((resolve) => setTimeout(resolve, attempt * 2000))
        }
      }
    }
  } catch (error) {
    await discard()
    throw error
  }

  const db = getDb()
  const updated = await db
    .update(schema.generations)
    .set({ status: "completed", outputs, completedAt: new Date() })
    .where(
      and(eq(schema.generations.id, row.id), isNull(schema.generations.removedAt))
    )
    .returning({ id: schema.generations.id })

  // The member removed the generation while it was running: drop the result
  // and the row that was kept for the run.
  if (updated.length === 0) {
    await discard()
    await db.delete(schema.generations).where(eq(schema.generations.id, row.id))
  }

  return { generationId: row.id, outputs: outputs.length }
}

type ProviderVideo =
  | { type: "url"; url: string }
  | { type: "base64"; data: string; mediaType: string }

/** Reads the finished video into memory, whichever way the provider sent it. */
async function readVideo(video: ProviderVideo): Promise<GeneratedFile> {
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
 * Generates one video on AI Gateway: starts the job, then checks on it until
 * the provider reports a result. The run is suspended between checks.
 */
export async function generateVideo(
  request: Parameters<typeof startVideo>[0] & { model: string }
): Promise<GeneratedFile> {
  const { operation } = await startVideo(request)
  log.info("Video generation started", { operation })

  const deadline = Date.now() + VIDEO_TIMEOUT_MS

  while (Date.now() < deadline) {
    await wait.for({ seconds: POLL_INTERVAL_SECONDS })

    let result: Awaited<ReturnType<typeof getVideoStatus>>
    try {
      result = await getVideoStatus(request.model, { operation })
    } catch (error) {
      // A failed check is retried on the next tick rather than failing the run.
      log.warn("Video status check failed", { error })
      continue
    }

    if (result.status === "pending") continue
    if (result.status === "error") throw new AbortTaskRunError(result.error)

    const video = result.videos[0]
    if (video?.type !== "url" && video?.type !== "base64") {
      throw new AbortTaskRunError(
        "The generation finished without a playable video."
      )
    }

    // The provider-hosted link expires, so the bytes are read right away.
    for (let attempt = 1; ; attempt++) {
      try {
        return await readVideo(video)
      } catch (error) {
        if (attempt === 3) throw error
        log.warn("Reading the video failed, retrying", { error, attempt })
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000))
      }
    }
  }

  throw new AbortTaskRunError("The generation timed out.")
}
