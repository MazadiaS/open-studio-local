import { deleteProject, isRecastId, readProject, updateProject } from "@/lib/recast/store"
import { applyEdit, viewOf } from "@/lib/recast/view"
import { requireMember } from "@/lib/server/session"

/** One recast, with its tasks' live steps. */
export async function GET(_request: Request, { params }: RouteContext<"/api/recasts/[id]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  return Response.json({ recast: await viewOf(project) })
}

/** Saves what the member edited: trim, mode, prompt, presets, cast, targets, output settings, consent. */
export async function PATCH(request: Request, { params }: RouteContext<"/api/recasts/[id]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  if (!isRecastId(id) || !(await readProject(id))) return Response.json({ error: "Not found." }, { status: 404 })
  const body = await request.json().catch(() => null)
  if (typeof body !== "object" || body === null) return Response.json({ error: "Invalid edit." }, { status: 400 })

  let problem: string | undefined
  const project = await updateProject(id, (current) => {
    const draft = structuredClone(current)
    problem = applyEdit(draft, body as Record<string, unknown>)
    // A refused edit changes nothing.
    return problem ? current : draft
  })
  if (problem) return Response.json({ error: problem }, { status: 400 })
  return Response.json({ recast: await viewOf(project) })
}

/** Deletes a recast and all its files, unless one of its tasks is queued or running. */
export async function DELETE(_request: Request, { params }: RouteContext<"/api/recasts/[id]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return new Response(null, { status: 204 })
  if (project.tasks.some((task) => task.status === "running" || task.status === "queued")) {
    return Response.json({ error: "Stop its queued and running tasks first." }, { status: 409 })
  }
  await deleteProject(id)
  return new Response(null, { status: 204 })
}
