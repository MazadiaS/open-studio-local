import { requireMember } from "@/lib/server/session"
import { extensionFor, putObject, uploadPrefix } from "@/lib/storage"

const MB = 1024 * 1024

/** What a member may upload as a reference, and how large it may be. */
const LIMITS: Record<string, number> = {
  "image/jpeg": 20 * MB,
  "image/png": 20 * MB,
  "image/webp": 20 * MB,
  "video/mp4": 100 * MB,
  "video/quicktime": 100 * MB,
}

/**
 * Stores a reference image or clip in the organization's part of the bucket
 * and returns its key, which a generation request can then point at.
 */
export async function POST(request: Request) {
  const member = await requireMember()
  if (member.error) return member.error

  const form = await request.formData().catch(() => null)
  const file = form?.get("file")

  if (!(file instanceof File)) {
    return Response.json({ error: "Attach a file." }, { status: 400 })
  }

  const limit = LIMITS[file.type]
  if (!limit) {
    return Response.json(
      { error: "Use a JPEG, PNG or WebP image, or an MP4 or MOV clip." },
      { status: 415 }
    )
  }
  if (file.size > limit) {
    return Response.json(
      { error: `That file is over the ${limit / MB} MB limit.` },
      { status: 413 }
    )
  }

  const key = `${uploadPrefix(member.orgId)}${crypto.randomUUID()}.${extensionFor(file.type)}`
  await putObject(key, new Uint8Array(await file.arrayBuffer()), file.type)

  return Response.json({ key })
}
