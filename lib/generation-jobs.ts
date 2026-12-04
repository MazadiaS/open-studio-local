import { auth, runs } from "@trigger.dev/sdk"
import { and, desc, eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import type { GenerationRow } from "@/lib/db/schema"
import type { VideoJob } from "@/lib/video-job"

/** Shapes a row for the browser, with a token to follow it while it runs. */
export async function toVideoJob(row: GenerationRow): Promise<VideoJob> {
  const pending = row.status === "pending" && row.runId

  return {
    id: row.id,
    prompt: row.prompt,
    duration: row.duration,
    aspectRatio: row.aspectRatio,
    resolution: row.resolution,
    audio: row.audio,
    createdAt: row.createdAt.getTime(),
    status: row.status,
    error: row.error ?? undefined,
    videoUrl:
      row.status === "completed" ? `/api/video/${row.id}/file` : undefined,
    runId: pending ? row.runId! : undefined,
    publicAccessToken: pending
      ? await auth.createPublicToken({
          scopes: { read: { runs: [row.runId!] } },
          expirationTime: "1d",
        })
      : undefined,
  }
}

/**
 * The task records how its own run ends, but a run that never starts, such as
 * one that expires in the queue or is cancelled, cannot. This settles a
 * pending row whose run is over without having done so.
 */
async function reconcile(row: GenerationRow): Promise<GenerationRow> {
  if (row.status !== "pending" || !row.runId) return row

  try {
    const run = await runs.retrieve(row.runId)
    if (!run.isCompleted || run.isSuccess) return row

    const [settled] = await getDb()
      .update(schema.generations)
      .set({
        status: "error",
        error:
          run.status === "EXPIRED"
            ? "The generation waited too long to start. Try again."
            : (run.error?.message ?? "The generation did not finish."),
        completedAt: new Date(),
      })
      .where(
        and(
          eq(schema.generations.id, row.id),
          eq(schema.generations.status, "pending")
        )
      )
      .returning()
    if (settled) return settled

    // The task settled it in the meantime.
    const [current] = await getDb()
      .select()
      .from(schema.generations)
      .where(eq(schema.generations.id, row.id))
    return current ?? row
  } catch (error) {
    console.error("Failed to reconcile generation", row.id, error)
    return row
  }
}

/** A user's generations, newest first. */
export async function listVideoJobs(userId: string) {
  const rows = await getDb()
    .select()
    .from(schema.generations)
    .where(eq(schema.generations.userId, userId))
    .orderBy(desc(schema.generations.createdAt))
    .limit(100)

  return Promise.all(rows.map(async (row) => toVideoJob(await reconcile(row))))
}
