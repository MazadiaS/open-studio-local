import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { isRecastId, projectDir, readProject, removeFiles, updateProject } from "@/lib/recast/store"
import { viewOf } from "@/lib/recast/view"
import { requireMember } from "@/lib/server/session"

const MB = 1024 * 1024
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }

/**
 * The member's own restyle keyframe (a `file` field): used instead of a Qwen
 * one. It should show the clip's first frame as it is to look; it is fitted to
 * the working size (centre crop).
 */
export async function POST(request: Request, { params }: RouteContext<"/api/recasts/[id]/keyframe">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  if (!project.work) return Response.json({ error: "Prepare the clip first." }, { status: 400 })
  const form = await request.formData().catch(() => null)
  const file = form?.get("file")
  if (!(file instanceof File)) return Response.json({ error: "Attach a picture." }, { status: 400 })
  const extension = TYPES[file.type]
  if (!extension) return Response.json({ error: "Use a PNG, JPEG or WebP picture." }, { status: 415 })
  if (file.size > 20 * MB) return Response.json({ error: "Pictures up to 20 MB." }, { status: 413 })

  const at = Date.now()
  const name = `keyframes/upload_${at}.${extension}`
  await mkdir(path.join(projectDir(id), "keyframes"), { recursive: true })
  await writeFile(path.join(projectDir(id), name), new Uint8Array(await file.arrayBuffer()))
  let previous: string | undefined
  const updated = await updateProject(id, (p) => {
    previous = p.keyframe?.file
    p.keyframe = { file: name, seed: 0, prompt: "(uploaded keyframe)", at, source: "upload" }
  })
  if (previous) await removeFiles(id, [previous])
  return Response.json({ recast: await viewOf(updated) })
}

/** Drops the keyframe (the next restyle makes a new one). */
export async function DELETE(_request: Request, { params }: RouteContext<"/api/recasts/[id]/keyframe">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  if (!isRecastId(id) || !(await readProject(id))) return Response.json({ error: "Not found." }, { status: 404 })
  let previous: string | undefined
  const updated = await updateProject(id, (p) => {
    previous = p.keyframe?.file
    p.keyframe = undefined
  })
  if (previous) await removeFiles(id, [previous])
  return Response.json({ recast: await viewOf(updated) })
}
