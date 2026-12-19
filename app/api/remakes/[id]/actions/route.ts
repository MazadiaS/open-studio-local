import { wanAnimateMissing } from "@/lib/local/wan-animate"
import { isRemakeId, readProject, updateProject } from "@/lib/remake/store"
import { TASK_ACTIONS, type Task, type TaskAction } from "@/lib/remake/types"
import { viewOf } from "@/lib/remake/view"
import { keepOriginalFrame, wakeRemakeWorker } from "@/lib/remake/worker"
import { requireMember } from "@/lib/server/session"

/**
 * Queues a step of a remake (the worker runs one at a time, oldest first),
 * cancels one, or keeps a shot's original frame as its keyframe.
 *
 *   { action: "download", url }            Source from a URL (yt-dlp, H.264 preferred)
 *   { action: "trim" }                     Cut project.trim out of the source
 *   { action: "analyze", threshold?, transcript? }
 *   { action: "keyframe", shot? }          shot = re-roll one; none = every shot without one
 *   { action: "render", shot? }            same (engine "reanimate" = H3, "motion" = Wan2.2-Animate)
 *   { action: "assemble" }
 *   { action: "cancel", task }             queued: dropped; running: stops after the current shot
 *   { action: "keep-original", shot }      use the shot's own first frame as its keyframe
 */
export async function POST(request: Request, { params }: RouteContext<"/api/remakes/[id]/actions">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRemakeId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const action = body.action

  if (action === "cancel") {
    const updated = await updateProject(id, (p) => {
      const task = p.tasks.find((candidate) => candidate.id === body.task)
      if (task?.status === "queued") {
        task.status = "cancelled"
        task.endedAt = Date.now()
      } else if (task?.status === "running") {
        task.cancelRequested = true
      }
    })
    return Response.json({ remake: await viewOf(updated) })
  }

  if (action === "keep-original") {
    const index = Number(body.shot)
    if (!project.shots[index]) return Response.json({ error: "No such shot." }, { status: 400 })
    await keepOriginalFrame(id, index)
    return Response.json({ remake: await viewOf((await readProject(id))!) })
  }

  if (!TASK_ACTIONS.includes(action as TaskAction)) {
    return Response.json({ error: "Unknown action." }, { status: 400 })
  }
  const motionMissing = action === "render" && project.engine === "motion" ? await wanAnimateMissing() : []
  const task: Task = {
    id: crypto.randomUUID(),
    action: action as TaskAction,
    status: "queued",
    createdAt: Date.now(),
  }

  // Checks that would only fail later in the queue, answered now.
  const problem = (() => {
    switch (task.action) {
      case "download": {
        const url = typeof body.url === "string" ? body.url.trim() : ""
        if (!/^https?:\/\/\S+$/.test(url) || url.length > 2000) return "Paste a video link (http or https)."
        task.url = url
        return undefined
      }
      case "trim":
        return project.source ? undefined : "Add a source clip first."
      case "analyze": {
        if (!project.trimmed) return "Cut the part to remake first."
        const threshold = Number(body.threshold ?? 0.3)
        if (!(threshold > 0 && threshold < 1)) return "The cut threshold is between 0 and 1."
        task.threshold = threshold
        task.transcript = body.transcript !== false
        return undefined
      }
      case "keyframe":
      case "render": {
        if (!project.shots.length) return "Analyze the clip first."
        if (body.shot !== undefined) {
          const shot = Number(body.shot)
          if (!project.shots[shot]) return "No such shot."
          task.shot = shot
          task.reroll = true
        }
        // Keyframes and motion transfer both put new characters over the people in the clip.
        if ((task.action === "keyframe" || project.engine === "motion") && !project.consent) {
          return "Tick the box that the replacements are fictional characters or people who agreed."
        }
        if (task.action === "render" && motionMissing.length) {
          return "Motion transfer needs Wan2.2-Animate, which is not installed in the :8190 ComfyUI."
        }
        return undefined
      }
      case "assemble":
        return project.shots.some((shot) => shot.render) ? undefined : "Render at least one shot first."
    }
  })()
  if (problem) return Response.json({ error: problem }, { status: 400 })

  // Steps that change the clip cannot run under steps that use it.
  if (
    (task.action === "trim" || task.action === "download" || task.action === "analyze") &&
    project.tasks.some((other) => other.status === "running" || other.status === "queued")
  ) {
    return Response.json({ error: "Wait for the queued steps of this remake to finish." }, { status: 409 })
  }

  const updated = await updateProject(id, (p) => {
    // Keep the last 60 tasks.
    p.tasks = [...p.tasks.slice(-59), task]
  })
  wakeRemakeWorker()
  return Response.json({ remake: await viewOf(updated), task: task.id })
}
