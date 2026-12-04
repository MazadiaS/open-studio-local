import { auth as clerkAuth } from "@clerk/nextjs/server"
import { and, eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { signVideoUrl } from "@/lib/storage"

/** How long a signed bucket link works, in seconds. */
const LINK_TTL = 60 * 60

/**
 * The permanent address of a generation's video. The bucket is private, so
 * this checks the video is the caller's and redirects to a fresh signed link;
 * the link expires, this address does not. `?download` saves the file instead.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/video/[id]/file">
) {
  const { isAuthenticated, userId } = await clerkAuth()

  if (!isAuthenticated) {
    return new Response("Sign in to watch this video.", { status: 401 })
  }

  const { id } = await params
  const [generation] = await getDb()
    .select({ storageKey: schema.generations.storageKey })
    .from(schema.generations)
    .where(
      and(eq(schema.generations.id, id), eq(schema.generations.userId, userId))
    )
    // An id that is not a uuid matches nothing.
    .catch(() => [])

  if (!generation?.storageKey) {
    return new Response("Video not found.", { status: 404 })
  }

  const download = new URL(request.url).searchParams.has("download")
  const url = await signVideoUrl(generation.storageKey, {
    expiresIn: LINK_TTL,
    downloadAs: download ? `openstudio-${id}.mp4` : undefined,
  })

  return new Response(null, {
    status: 307,
    headers: {
      Location: url,
      // Seeking re-requests this address; reuse the link while it is valid.
      "Cache-Control": `private, max-age=${LINK_TTL - 10 * 60}`,
    },
  })
}
