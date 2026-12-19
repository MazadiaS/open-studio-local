import { eq } from "drizzle-orm"
import { connection } from "next/server"

import { getDb, schema } from "@/lib/db"
import { getQueue } from "@/lib/local/comfy"

/** Where the shared ComfyUI stands, and how many of our generations wait. */
export async function GET() {
  // Live data on every request, never prerendered at build time.
  await connection()
  const ours = await getDb()
    .select({ id: schema.generations.id })
    .from(schema.generations)
    .where(eq(schema.generations.status, "pending"))

  try {
    const queue = await getQueue()
    return Response.json({
      online: true,
      running: queue.queue_running.length,
      pending: queue.queue_pending.length,
      ours: ours.length,
    })
  } catch {
    return Response.json({ online: false, running: 0, pending: 0, ours: ours.length })
  }
}
