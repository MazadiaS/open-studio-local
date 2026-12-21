import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { isRecastId, projectDir, readProject, removeFiles, updateProject } from "@/lib/recast/store"
import { REF_KINDS, type Ref, type RefKind } from "@/lib/recast/types"
import { forgetRef, viewOf } from "@/lib/recast/view"
import { requireMember } from "@/lib/server/session"

const MB = 1024 * 1024
const MAX_REFS = 30
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }

const kindOf = (value: unknown): RefKind | undefined => (REF_KINDS.includes(value as RefKind) ? (value as RefKind) : undefined)

/**
 * Reference pictures for the project's library: one or more `file` fields, a
 * `kind` (character, outfit, object, location, style) and an optional `name`
 * (else the file name). Up to 30 per project, 20 MB each.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/recasts/[id]/refs">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })

  const form = await request.formData().catch(() => null)
  const files = (form?.getAll("file") ?? []).filter((value): value is File => value instanceof File)
  if (!files.length) return Response.json({ error: "Attach a picture." }, { status: 400 })
  const kind = kindOf(form?.get("kind") ?? "character")
  if (!kind) return Response.json({ error: "Unknown kind." }, { status: 400 })
  if (project.refs.length + files.length > MAX_REFS) {
    return Response.json({ error: `Up to ${MAX_REFS} reference pictures per project.` }, { status: 400 })
  }
  for (const file of files) {
    if (!TYPES[file.type]) return Response.json({ error: "Use PNG, JPEG or WebP pictures." }, { status: 415 })
    if (file.size > 20 * MB) return Response.json({ error: "Pictures up to 20 MB each." }, { status: 413 })
  }

  const given = typeof form?.get("name") === "string" ? String(form?.get("name")).trim().slice(0, 80) : ""
  const added: Ref[] = []
  await mkdir(path.join(projectDir(id), "refs"), { recursive: true })
  for (const file of files) {
    const refId = crypto.randomUUID()
    const name = `${refId}.${TYPES[file.type]}`
    await writeFile(path.join(projectDir(id), "refs", name), new Uint8Array(await file.arrayBuffer()))
    added.push({
      id: refId,
      file: `refs/${name}`,
      name: (files.length === 1 && given) || file.name.replace(/\.[^.]+$/, "").slice(0, 80),
      kind,
      at: Date.now(),
    })
  }
  let refused = false
  const updated = await updateProject(id, (p) => {
    if (p.refs.length + added.length > MAX_REFS) {
      refused = true
      return
    }
    p.refs.push(...added)
  })
  if (refused) {
    await removeFiles(id, added.map((ref) => ref.file))
    return Response.json({ error: `Up to ${MAX_REFS} reference pictures per project.` }, { status: 400 })
  }
  return Response.json({ recast: await viewOf(updated), refs: added })
}

/** Renames a reference or changes its kind: { ref, kind?, name? }. */
export async function PATCH(request: Request, { params }: RouteContext<"/api/recasts/[id]/refs">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  if (!isRecastId(id) || !(await readProject(id))) return Response.json({ error: "Not found." }, { status: 404 })
  const body = ((await request.json().catch(() => null)) ?? {}) as { ref?: unknown; kind?: unknown; name?: unknown }
  const kind = body.kind === undefined ? undefined : kindOf(body.kind)
  if (body.kind !== undefined && !kind) return Response.json({ error: "Unknown kind." }, { status: 400 })
  let found = false
  const updated = await updateProject(id, (p) => {
    const ref = p.refs.find((candidate) => candidate.id === body.ref)
    if (!ref) return
    found = true
    if (kind) ref.kind = kind
    if (typeof body.name === "string") ref.name = body.name.trim().slice(0, 80)
  })
  if (!found) return Response.json({ error: "No such picture." }, { status: 404 })
  return Response.json({ recast: await viewOf(updated) })
}

/** Deletes a reference (?ref=<id>) and every use of it, unless a queued run may still need it. */
export async function DELETE(request: Request, { params }: RouteContext<"/api/recasts/[id]/refs">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  const refId = new URL(request.url).searchParams.get("ref")
  const ref = project.refs.find((candidate) => candidate.id === refId)
  if (!ref) return Response.json({ error: "No such picture." }, { status: 404 })
  const waiting = project.runs.some(
    (run) => (run.status === "queued" || run.status === "running") && run.settings.refs.some((used) => used.id === ref.id)
  )
  if (waiting) return Response.json({ error: "A queued or running version may use this picture; wait for it first." }, { status: 409 })
  const updated = await updateProject(id, (p) => forgetRef(p, ref.id))
  await removeFiles(id, [ref.file])
  return Response.json({ recast: await viewOf(updated) })
}
