import { deleteProject, isRemakeId, readProject, updateProject } from "@/lib/remake/store"
import { wanAnimateMissing } from "@/lib/local/wan-animate"
import { applyEdit, viewOf } from "@/lib/remake/view"
import { requireMember } from "@/lib/server/session"

/** One remake, with its tasks' live steps. */
export async function GET(_request: Request, { params }: RouteContext<"/api/remakes/[id]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRemakeId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  return Response.json({ remake: await viewOf(project) })
}

/** Saves what the member edited: trim, cast, speakers, shots, style, size, consent. */
export async function PATCH(request: Request, { params }: RouteContext<"/api/remakes/[id]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  if (!isRemakeId(id) || !(await readProject(id))) return Response.json({ error: "Not found." }, { status: 404 })
  const body = await request.json().catch(() => null)
  if (typeof body !== "object" || body === null) return Response.json({ error: "Invalid edit." }, { status: 400 })

  let problem: string | undefined
  const motionInstalled = (await wanAnimateMissing()).length === 0
  const project = await updateProject(id, (current) => {
    problem = applyEdit(current, body as Record<string, unknown>, { motionInstalled })
    // A refused edit changes nothing.
    if (problem) return undefined
  })
  if (problem) return Response.json({ error: problem }, { status: 400 })
  return Response.json({ remake: await viewOf(project) })
}

/** Deletes a remake and all its files, unless one of its steps is running. */
export async function DELETE(_request: Request, { params }: RouteContext<"/api/remakes/[id]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRemakeId(id) ? await readProject(id) : undefined
  if (!project) return new Response(null, { status: 204 })
  if (project.tasks.some((task) => task.status === "running" || task.status === "queued")) {
    return Response.json({ error: "Stop its running steps first." }, { status: 409 })
  }
  await deleteProject(id)
  return new Response(null, { status: 204 })
}
