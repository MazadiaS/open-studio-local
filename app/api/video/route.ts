import { auth as clerkAuth } from "@clerk/nextjs/server"
import { tasks } from "@trigger.dev/sdk"
import { eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { listVideoJobs, toVideoJob } from "@/lib/generation-jobs"
import { parseVideoSettings } from "@/lib/video-model"
import type { generateVideoTask } from "@/src/trigger/generate-video"

/** The signed-in user's generations, newest first. */
export async function GET() {
  const { isAuthenticated, userId } = await clerkAuth()

  if (!isAuthenticated) {
    return Response.json({ error: "Sign in to see your videos." }, { status: 401 })
  }

  return Response.json({ jobs: await listVideoJobs(userId) })
}

/**
 * Records a video generation, hands it to the `generate-video` Trigger.dev
 * task and returns straight away with the job to follow.
 */
export async function POST(request: Request) {
  // Generations cost money, so only signed-in users can start one.
  const { isAuthenticated, userId } = await clerkAuth()

  if (!isAuthenticated) {
    return Response.json(
      { error: "Sign in to generate videos." },
      { status: 401 }
    )
  }

  const settings = parseVideoSettings(await request.json().catch(() => null))

  if (!settings) {
    return Response.json({ error: "Invalid video settings." }, { status: 400 })
  }

  const db = getDb()
  let generationId: string | undefined

  try {
    const [created] = await db
      .insert(schema.generations)
      .values({ ...settings, userId })
      .returning()
    generationId = created.id

    const handle = await tasks.trigger<typeof generateVideoTask>(
      "generate-video",
      { ...settings, userId, generationId },
      {
        tags: [userId],
        // One generation at a time per user; the task enforces the daily limit.
        concurrencyKey: userId,
        // A backlog from one user expires instead of running hours later.
        ttl: "15m",
      }
    )
    await db
      .update(schema.generations)
      .set({ runId: handle.id })
      .where(eq(schema.generations.id, generationId))

    return Response.json({
      job: await toVideoJob({ ...created, runId: handle.id }),
    })
  } catch (error) {
    console.error("Failed to start video generation", error)
    // Nothing is running for this row, so it would stay pending forever.
    if (generationId) {
      await db
        .delete(schema.generations)
        .where(eq(schema.generations.id, generationId))
        .catch(() => {})
    }
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not start the generation.",
      },
      { status: 502 }
    )
  }
}
