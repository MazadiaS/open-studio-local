import { eq } from "drizzle-orm"

import {
  getImageModel,
  getLipsyncModel,
  getSpeechModel,
  getVideoModel,
  EDIT_MODEL,
} from "@/lib/catalog"
import { getAdFormat } from "@/lib/studios"
import { InsufficientCreditsError, charge, refund } from "@/lib/credits"
import { getDb, schema } from "@/lib/db"
import {
  GENERATION_KINDS,
  creditCost,
  parseGenerationSettings,
  type GenerationKind,
  type GenerationSettings,
} from "@/lib/generation"
import { dispatch, listJobs, saveRunId, toJob } from "@/lib/generations"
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
    case "cinema":
      return "Cinema Studio"
    case "lipsync":
      return `Lipsync Studio · ${getLipsyncModel(settings.model)!.name}`
    case "marketing":
      return `Marketing Studio · ${getAdFormat(settings.format)!.name}`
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

  let runId
  try {
    runId = await dispatch(created)
  } catch (error) {
    console.error("Failed to start generation", error)
    // Nothing is running for this row: give the credits back and drop it,
    // together. If the handover did go through, its run finds no row and stops.
    await db
      .transaction(async (tx) => {
        await refund(created, tx)
        await tx
          .delete(schema.generations)
          .where(eq(schema.generations.id, created.id))
      })
      .catch((error) => console.error("Failed to undo generation", error))
    return Response.json(
      { error: "Could not start the generation. You were not charged." },
      { status: 502 }
    )
  }

  // The run exists from here on, so the generation stays recorded and charged
  // whatever else goes wrong; the task settles it when the run ends.
  await saveRunId(created.id, runId)
  const job = await toJob({ ...created, runId }).catch((error) => {
    console.error("Failed to create a run token", error)
    // Without a token the browser cannot follow the run, only reload the job.
    return toJob(created)
  })

  return Response.json({ job })
}
