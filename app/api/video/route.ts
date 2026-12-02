import { auth as clerkAuth } from "@clerk/nextjs/server"
import { auth, tasks } from "@trigger.dev/sdk"

import { parseVideoSettings } from "@/lib/video-model"
import type { generateVideoTask } from "@/src/trigger/generate-video"

/**
 * Hands a video generation to the `generate-video` Trigger.dev task and
 * returns straight away with the run to follow and a token that can read it.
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

  try {
    const handle = await tasks.trigger<typeof generateVideoTask>(
      "generate-video",
      { ...settings, userId },
      {
        tags: [userId],
        // One generation at a time per user; the task enforces the daily limit.
        concurrencyKey: userId,
        // A backlog from one user expires instead of running hours later.
        ttl: "15m",
      }
    )
    // The handle's own token lasts an hour; jobs stay in the feed for longer.
    const publicAccessToken = await auth.createPublicToken({
      scopes: { read: { runs: [handle.id] } },
      expirationTime: "7d",
    })

    return Response.json({ runId: handle.id, publicAccessToken })
  } catch (error) {
    console.error("Failed to start video generation", error)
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
