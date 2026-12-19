import { eq } from "drizzle-orm"
import { connection } from "next/server"

import { getDb, schema } from "@/lib/db"
import { getQueue } from "@/lib/local/comfy"
import { latentUpscaler } from "@/lib/local/quality"

/**
 * Where the shared ComfyUI stands, how many of our generations wait, and
 * whether the 1080p upscaler is installed.
 */
export async function GET() {
  // Live data on every request, never prerendered at build time.
  await connection()
  const ours = await getDb()
    .select({ id: schema.generations.id })
    .from(schema.generations)
    .where(eq(schema.generations.status, "pending"))

  try {
    const [queue, upscaler] = await Promise.all([getQueue(), latentUpscaler()])
    return Response.json({
      online: true,
      running: queue.queue_running.length,
      pending: queue.queue_pending.length,
      ours: ours.length,
      // The 1080p two-pass mode needs this file in ComfyUI.
      upscaler: Boolean(upscaler),
    })
  } catch {
    return Response.json({
      online: false,
      running: 0,
      pending: 0,
      ours: ours.length,
      upscaler: false,
    })
  }
}
