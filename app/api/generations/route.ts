import { tasks } from "@trigger.dev/sdk"
import { eq } from "drizzle-orm"

import {
  getImageModel,
  getSpeechModel,
  getVideoModel,
  EDIT_MODEL,
} from "@/lib/catalog"
import { InsufficientCreditsError, charge, refund } from "@/lib/credits"
import { getDb, schema } from "@/lib/db"
import {
  GENERATION_KINDS,
  TASK_IDS,
  creditCost,
  parseGenerationSettings,
  type GenerationKind,
  type GenerationSettings,
} from "@/lib/generation"
import { listJobs, toJob } from "@/lib/generations"
import { requireMember } from "@/lib/server/session"
import { uploadPrefix } from "@/lib/storage"

/** The line a generation gets in the credit ledger. */
function describe(settings: GenerationSettings) {
  switch (settings.kind) {
    case "video":
      return `Video · ${getVideoModel(settings.model)!.name}`
    case "video-edit":
      return `Edit video · ${EDIT_MODEL.name}`
    case "image":
      return `Image · ${getImageModel(settings.model)!.name}`
    case "audio":
      return `Voiceover · ${getSpeechModel(settings.model)!.name}`
  }
}

/** The organization's generations of one kind, newest first. */
export async function GET(request: Request) {
  const member = await requireMember()
  if (member.error) return member.error

  const kind = new URL(request.url).searchParams.get("kind")
  if (!GENERATION_KINDS.includes(kind as GenerationKind)) {
    return Response.json({ error: "Unknown kind." }, { status: 400 })
  }

  return Response.json({
    jobs: await listJobs(member.orgId, kind as GenerationKind),
  })
}

/**
 * Charges the organization, records the generation, hands it to its
 * Trigger.dev task and returns straight away with the job to follow.
 */
export async function POST(request: Request) {
  const member = await requireMember()
  if (member.error) return member.error
  const { userId, orgId } = member

  const settings = parseGenerationSettings(
    await request.json().catch(() => null),
    uploadPrefix(orgId)
  )
  if (!settings) {
    return Response.json({ error: "Invalid settings." }, { status: 400 })
  }

  const credits = creditCost(settings)
  const db = getDb()

  let created
  try {
    // The charge and the generation commit together or not at all.
    created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(schema.generations)
        .values({ orgId, userId, kind: settings.kind, settings, credits })
        .returning()
      await charge(tx, {
        orgId,
        userId,
        generationId: row.id,
        credits,
        description: describe(settings),
      })
      return row
    })
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      return Response.json(
        { error: error.message, code: "insufficient_credits" },
        { status: 402 }
      )
    }
    console.error("Failed to record generation", error)
    return Response.json(
      { error: "Could not start the generation." },
      { status: 500 }
    )
  }

  try {
    const handle = await tasks.trigger(
      TASK_IDS[settings.kind],
      { generationId: created.id },
      {
        tags: [orgId, userId],
        // A backlog expires instead of running, and charging, hours later.
        ttl: "15m",
      }
    )
    await db
      .update(schema.generations)
      .set({ runId: handle.id })
      .where(eq(schema.generations.id, created.id))

    return Response.json({ job: await toJob({ ...created, runId: handle.id }) })
  } catch (error) {
    console.error("Failed to start generation", error)
    // Nothing is running for this row: give the credits back and drop it.
    await refund(created).catch(() => {})
    await db
      .delete(schema.generations)
      .where(eq(schema.generations.id, created.id))
      .catch(() => {})
    return Response.json(
      { error: "Could not start the generation. You were not charged." },
      { status: 502 }
    )
  }
}
