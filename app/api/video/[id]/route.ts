import { auth as clerkAuth } from "@clerk/nextjs/server"
import { and, eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { deleteVideo } from "@/lib/storage"

/**
 * Removes one of the user's generations and its stored video. A generation
 * that is still running keeps running; the task discards its result.
 */
export async function DELETE(
  _request: Request,
  { params }: RouteContext<"/api/video/[id]">
) {
  const { isAuthenticated, userId } = await clerkAuth()

  if (!isAuthenticated) {
    return Response.json({ error: "Sign in first." }, { status: 401 })
  }

  const { id } = await params
  const [removed] = await getDb()
    .delete(schema.generations)
    .where(
      and(eq(schema.generations.id, id), eq(schema.generations.userId, userId))
    )
    .returning({ storageKey: schema.generations.storageKey })
    // An id that is not a uuid matches nothing.
    .catch(() => [])

  if (removed?.storageKey) {
    await deleteVideo(removed.storageKey).catch((error) =>
      console.error("Failed to delete stored video", removed.storageKey, error)
    )
  }

  return new Response(null, { status: 204 })
}
