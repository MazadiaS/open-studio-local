import { getBalance } from "@/lib/credits"
import { requireMember } from "@/lib/server/session"
import {
  UPLOAD_TTL_MS,
  extensionFor,
  listObjects,
  putObject,
  uploadPrefix,
} from "@/lib/storage"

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
 * What one organization may hold at a time. Uploads expire after a day (see
 * the `sweep-uploads` task), so this is also the most it can add in a day.
 */
const QUOTA = { bytes: 2048 * MB, files: 200 }

/** The file's own name, made safe for a key: `My%20Clip.mp4` becomes `my-clip`. */
function baseName(file: File) {
  return decodeURIComponent(file.name)
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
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

  // Storage is paid for by generations, so an organization that cannot
  // start one has no use for a reference, and no allowance to store it.
  if ((await getBalance(member.orgId)) <= 0) {
    return Response.json(
      { error: "Add credits to upload references.", code: "insufficient_credits" },
      { status: 402 }
    )
  }

  const prefix = uploadPrefix(member.orgId)
  const expired = Date.now() - UPLOAD_TTL_MS
  // Expired files are on their way out and do not count.
  const stored = (await listObjects(prefix)).filter(
    (object) => object.modifiedAt.getTime() > expired
  )
  const bytes = stored.reduce((total, object) => total + object.size, 0)
  if (stored.length >= QUOTA.files || bytes + file.size > QUOTA.bytes) {
    return Response.json(
      {
        error:
          "Your organization has reached its limit for reference uploads. They clear a day after they are added.",
      },
      { status: 429 }
    )
  }

  // The name is only there to make the bucket readable; the uuid keeps it unique.
  const key = `${prefix}${crypto.randomUUID()}-${baseName(file)}.${extensionFor(file.type)}`
  await putObject(key, new Uint8Array(await file.arrayBuffer()), file.type)

  return Response.json({ key })
}
