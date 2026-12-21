import { rm } from "node:fs/promises"

import { recastMissing } from "@/lib/recast/models"
import { autoPlan, DESCRIBE_THE_CLIP, restyleHasChange, restyleUsesKeyframe } from "@/lib/recast/prompts"
import { MAX_SECONDS, MIN_SECONDS, windowStarts } from "@/lib/recast/sizes"
import { isRecastId, readProject, runDir, updateProject } from "@/lib/recast/store"
import { TASK_ACTIONS, type Run, type Task, type TaskAction } from "@/lib/recast/types"
import { viewOf } from "@/lib/recast/view"
import { isRunId, settingsOf, swapProblem, wakeRecastWorker } from "@/lib/recast/worker"
import { requireMember } from "@/lib/server/session"

const CONSENT = "Tick the box that you may use this clip and that the replacements are fictional characters or people who agreed."

/**
 * Queues a Recast task (the worker runs one at a time, oldest first), cancels
 * one, or deletes a run.
 *
 *   { action: "prepare" }                   Trim to 4-30 s, 16 fps, working size; sound; first frame
 *   { action: "mask", targetId }            Track a swap target with SAM2 from its points
 *   { action: "keyframe" }                  (Re-)make the restyle keyframe with Qwen-Image-Edit
 *   { action: "generate", versions? }       1-4 runs with different seeds (the project's mode and settings)
 *   { action: "cancel", task }              queued: dropped; running: stopped (ours only) after the current window
 *   { action: "delete-run", run }           a finished, failed or cancelled run and its files
 *   { action: "retry-run", run }            a failed or cancelled run again, reusing its finished windows and parts
 */
export async function POST(request: Request, { params }: RouteContext<"/api/recasts/[id]/actions">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const action = body.action
  const busy = (task: Task) => task.status === "queued" || task.status === "running"

  if (action === "cancel") {
    const updated = await updateProject(id, (p) => {
      const task = p.tasks.find((candidate) => candidate.id === body.task)
      if (task?.status === "queued") {
        task.status = "cancelled"
        task.endedAt = Date.now()
        const run = task.runId ? p.runs.find((candidate) => candidate.id === task.runId) : undefined
        if (run) {
          run.status = "cancelled"
          run.endedAt = Date.now()
        }
      } else if (task?.status === "running") {
        task.cancelRequested = true
      }
    })
    return Response.json({ recast: await viewOf(updated) })
  }

  if (action === "delete-run") {
    const run = project.runs.find((candidate) => candidate.id === body.run)
    if (!run || !isRunId(run.id)) return Response.json({ error: "No such run." }, { status: 404 })
    if (run.status === "queued" || run.status === "running") {
      return Response.json({ error: "Stop it first." }, { status: 409 })
    }
    const updated = await updateProject(id, (p) => {
      p.runs = p.runs.filter((candidate) => candidate.id !== run.id)
    })
    await rm(runDir(id, run.id), { recursive: true, force: true })
    return Response.json({ recast: await viewOf(updated) })
  }

  if (action === "retry-run") {
    const run = project.runs.find((candidate) => candidate.id === body.run)
    if (!run || !isRunId(run.id)) return Response.json({ error: "No such run." }, { status: 404 })
    if (run.status !== "error" && run.status !== "cancelled") return Response.json({ error: "Only a failed or stopped run can be tried again." }, { status: 409 })
    if (project.tasks.some((task) => busy(task) && task.runId === run.id)) return Response.json({ error: "It is already queued." }, { status: 409 })
    if (!project.work) return Response.json({ error: "Prepare the clip first." }, { status: 400 })
    const missing = await recastMissing()
    if (missing.vace.length || (run.resolution !== "480p" && missing.upscale.length)) {
      return Response.json({ error: `The :8190 ComfyUI is missing: ${[...missing.vace, ...(run.resolution !== "480p" ? missing.upscale : [])].join(", ")}.` }, { status: 400 })
    }
    const task: Task = { id: crypto.randomUUID(), action: "generate", status: "queued", createdAt: Date.now(), runId: run.id }
    const updated = await updateProject(id, (p) => {
      const current = p.runs.find((candidate) => candidate.id === run.id)
      if (current) {
        current.status = "queued"
        current.error = undefined
        current.endedAt = undefined
        current.pending = undefined
      }
      const kept = p.tasks.filter((candidate, index) => busy(candidate) || index >= p.tasks.length - 60)
      p.tasks = [...kept, task]
    })
    wakeRecastWorker()
    return Response.json({ recast: await viewOf(updated), tasks: [task.id], runs: [run.id] })
  }

  if (!TASK_ACTIONS.includes(action as TaskAction)) return Response.json({ error: "Unknown action." }, { status: 400 })
  const now = Date.now()
  const newTask = (extra: Partial<Task> = {}): Task => ({
    id: crypto.randomUUID(),
    action: action as TaskAction,
    status: "queued",
    createdAt: now,
    ...extra,
  })
  const missing = await recastMissing()
  const work = project.work

  // Checks that would only fail later in the queue, answered now.
  let tasks: Task[] = []
  const runs: Run[] = []
  const problem = (() => {
    switch (action as TaskAction) {
      case "prepare": {
        if (!project.source) return "Upload a clip first."
        const length = project.trim.end - project.trim.start
        if (length < MIN_SECONDS - 0.001 || length > MAX_SECONDS + 0.001) {
          return `The part to recast must be ${MIN_SECONDS}-${MAX_SECONDS} s long (it is ${length.toFixed(2)} s).`
        }
        // The clip changes under everything else.
        if (project.tasks.some(busy)) return "Wait for the queued and running tasks to finish."
        tasks = [newTask()]
        return undefined
      }
      case "mask": {
        if (!work) return "Prepare the clip first."
        const target = project.targets.find((candidate) => candidate.id === body.targetId)
        if (!target) return "No such target (save your changes first)."
        if (!target.points.length) return "Click the target on the first frame first."
        if (missing.vace.length) return `Tracking needs files the :8190 ComfyUI does not have: ${missing.vace.join(", ")}.`
        if (project.tasks.some((task) => busy(task) && task.action === "mask" && task.targetId === target.id)) {
          return "This target is already being tracked."
        }
        tasks = [newTask({ targetId: target.id })]
        return undefined
      }
      case "keyframe": {
        if (!work) return "Prepare the clip first."
        if (!project.consent) return CONSENT
        if (!restyleHasChange(settingsOf(project), project.refs)) return "Pick a style, a scene or characters, or write a prompt."
        if (project.tasks.some((task) => busy(task) && task.action === "keyframe")) return "A keyframe is already being made."
        tasks = [newTask()]
        return undefined
      }
      case "generate": {
        if (!work) return "Prepare the clip first."
        if (!project.consent) return CONSENT
        if (missing.vace.length) return `Recast needs files the :8190 ComfyUI does not have: ${missing.vace.join(", ")}.`
        if (project.resolution !== "480p" && missing.upscale.length) {
          return `${project.resolution} needs SeedVR2, which the :8190 ComfyUI does not have: ${missing.upscale.join(", ")}.`
        }
        const settings = settingsOf(project)
        if (project.mode === "swap") {
          const swap = swapProblem(project, settings)
          if (swap) return swap
          if (settings.targets.some((target) => target.engine === "animate") && missing.animate.length) {
            return `Body + face needs Wan2.2-Animate, which the :8190 ComfyUI does not have: ${missing.animate.join(", ")}.`
          }
        }
        if (project.mode === "restyle" && !project.keyframe && !restyleHasChange(settings, project.refs)) {
          return "Pick a style, a scene or characters, write a prompt, or add a keyframe."
        }
        if (project.mode === "restyle" && !restyleUsesKeyframe(settings, project.refs, Boolean(project.keyframe)) && !settings.prompt.trim()) {
          return DESCRIBE_THE_CLIP
        }
        if (project.mode === "auto" && !autoPlan(project.refs).used.length) return "Add reference pictures first."
        const versions = body.versions === undefined ? project.versions : Number(body.versions)
        if (!Number.isInteger(versions) || versions < 1 || versions > 4) return "Versions: 1 to 4."
        const windows = windowStarts(work.frames).length
        for (let index = 0; index < versions; index++) {
          const run: Run = {
            id: crypto.randomUUID(),
            seed: Math.floor(Math.random() * 2 ** 31),
            mode: project.mode,
            resolution: project.resolution,
            status: "queued",
            createdAt: now + index,
            windows,
            passes: project.mode === "swap" ? settings.targets.length : 1,
            settings: structuredClone(settings),
          }
          runs.push(run)
          tasks.push({ ...newTask({ runId: run.id }), createdAt: now + index })
        }
        return undefined
      }
    }
  })()
  if (problem) return Response.json({ error: problem }, { status: 400 })

  const updated = await updateProject(id, (p) => {
    p.runs = [...p.runs, ...runs]
    // Keep the last 60 tasks (and every queued or running one).
    const kept = p.tasks.filter((task, index) => busy(task) || index >= p.tasks.length - 60)
    p.tasks = [...kept, ...tasks]
  })
  wakeRecastWorker()
  return Response.json({ recast: await viewOf(updated), tasks: tasks.map((task) => task.id), runs: runs.map((run) => run.id) })
}
