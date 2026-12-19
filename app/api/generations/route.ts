import { isTwoPass, RESOLUTION_LABELS } from "@/lib/catalog"
import { getDb, schema } from "@/lib/db"
import {
  GENERATION_KINDS,
  creditCost,
  parseGenerationSettings,
  type GenerationKind,
} from "@/lib/generation"
import { listJobs, toJob } from "@/lib/generations"
import { LATENT_UPSCALER, latentUpscaler } from "@/lib/local/quality"
import { LOCAL_KINDS, wakeWorker } from "@/lib/local/worker"
import { requireMember } from "@/lib/server/session"
import { uploadPrefix } from "@/lib/storage"

/** What each kind without a local model would need. */
const MISSING_MODEL: Partial<Record<GenerationKind, string>> = {
  "video-edit": "Edit Video needs the H3 ref2va or ControlNet models",
  image: "Image generation needs an image model (e.g. MiniMax H3-Image)",
  audio: "Voiceovers need a text-to-speech model",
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
 * Records the generation and returns straight away with the job to follow.
 * The worker in this process picks it up; closing the tab does not stop it.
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
  if (!(LOCAL_KINDS as readonly string[]).includes(settings.kind)) {
    return Response.json(
      {
        error: `${MISSING_MODEL[settings.kind] ?? "This needs a model"} that is not installed on this PC yet.`,
        code: "model_not_installed",
      },
      { status: 501 }
    )
  }

  // 1080p goes through H3's latent upscaler, which must be in ComfyUI.
  if ("resolution" in settings && isTwoPass(settings.resolution) && !(await latentUpscaler())) {
    return Response.json(
      {
        error: `${RESOLUTION_LABELS[settings.resolution]} needs the H3 latent upscaler (${LATENT_UPSCALER}), which is not installed in ComfyUI yet.`,
        code: "upscaler_not_installed",
      },
      { status: 501 }
    )
  }

  try {
    const [row] = await getDb()
      .insert(schema.generations)
      .values({ orgId, userId, kind: settings.kind, settings, credits: creditCost(settings) })
      .returning()
    wakeWorker()
    return Response.json({ job: toJob(row) })
  } catch (error) {
    console.error("Failed to record generation", error)
    return Response.json({ error: "Could not start the generation." }, { status: 500 })
  }
}
