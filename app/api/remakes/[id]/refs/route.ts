import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { isRemakeId, projectDir, readProject } from "@/lib/remake/store"
import { requireMember } from "@/lib/server/session"

const MB = 1024 * 1024
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }

/**
 * A reference picture for a replacement character (kept with the project, not
 * swept like general uploads). Returns its project path, e.g. refs/<uuid>.png;
 * the cast edit (PATCH) then lists it under the character.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/remakes/[id]/refs">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  if (!isRemakeId(id) || !(await readProject(id))) return Response.json({ error: "Not found." }, { status: 404 })

  const form = await request.formData().catch(() => null)
  const file = form?.get("file")
  if (!(file instanceof File)) return Response.json({ error: "Attach a picture." }, { status: 400 })
  const extension = TYPES[file.type]
  if (!extension) return Response.json({ error: "Use a PNG, JPEG or WebP picture." }, { status: 415 })
  if (file.size > 20 * MB) return Response.json({ error: "Pictures up to 20 MB." }, { status: 413 })

  const name = `${crypto.randomUUID()}.${extension}`
  await mkdir(path.join(projectDir(id), "refs"), { recursive: true })
  await writeFile(path.join(projectDir(id), "refs", name), new Uint8Array(await file.arrayBuffer()))
  return Response.json({ file: `refs/${name}` })
}
