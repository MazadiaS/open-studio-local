import { and, eq, ne } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { deleteOutputs } from "@/lib/generations"
import { requireMember } from "@/lib/server/session"

/**
 * Removes one of the organization's generations and its stored files. One
 * that is still pending is only hidden: its run may be queued or working, and
 * the row is what lets a run that fails or never starts be refunded. The task
 * drops the row, and any result, when the run ends.
 */
export async function DELETE(
  _request: Request,
  { params }: RouteContext<"/api/generations/[id]">
) {
  const member = await requireMember()
  if (member.error) return member.error

  const { id } = await params
  const db = getDb()
  const mine = and(
    eq(schema.generations.id, id),
    eq(schema.generations.orgId, member.orgId)
  )

  try {
    const hidden = await db
      .update(schema.generations)
      .set({ removedAt: new Date() })
      .where(and(mine, eq(schema.generations.status, "pending")))
      .returning({ id: schema.generations.id })

    if (hidden.length === 0) {
      const [removed] = await db
        .delete(schema.generations)
        .where(and(mine, ne(schema.generations.status, "pending")))
        .returning({ outputs: schema.generations.outputs })
      if (removed) await deleteOutputs(removed)
    }
  } catch {
    // An id that is not a uuid matches nothing.
  }

  return new Response(null, { status: 204 })
}
