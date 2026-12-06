import { and, eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { deleteOutputs } from "@/lib/generations"
import { requireMember } from "@/lib/server/session"

/**
 * Removes one of the organization's generations and its stored files. One
 * that is still running keeps running; the task discards its result.
 */
export async function DELETE(
  _request: Request,
  { params }: RouteContext<"/api/generations/[id]">
) {
  const member = await requireMember()
  if (member.error) return member.error

  const { id } = await params
  const [removed] = await getDb()
    .delete(schema.generations)
    .where(
      and(
        eq(schema.generations.id, id),
        eq(schema.generations.orgId, member.orgId)
      )
    )
    .returning({ outputs: schema.generations.outputs })
    // An id that is not a uuid matches nothing.
    .catch(() => [])

  if (removed) await deleteOutputs(removed)

  return new Response(null, { status: 204 })
}
