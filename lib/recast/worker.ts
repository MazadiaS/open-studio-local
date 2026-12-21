import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"

import {
  dequeue,
  freeIfIdle,
  interruptOurs,
  promptState,
  readOutput,
  submit,
  uploadImage,
  type Graph,
  type OutputFile,
} from "@/lib/local/comfy"
import { gpuWaiting, withGpu } from "@/lib/local/gpu-lock"
import { log } from "@/lib/local/log"
import {
  buildQwenEditGraph,
  h3QueueLength,
  qwenFeatures,
  qwenOurs,
  qwenResidentGb,
  qwenUp,
  removeSideFiles,
  startQwen,
  stopQwen,
  QWEN_URL,
} from "@/lib/local/qwen"
import { clearStep, getStep, setStep } from "@/lib/local/steps"
import { buildWanAnimateGraph } from "@/lib/local/wan-animate"
import { buildMaskGraph, buildRestyleGraph, buildSwapGraph, buildUpscaleGraph } from "@/lib/recast/graphs"
import {
  compareVideo,
  concatClips,
  countFrames,
  cutFrames,
  joinWindows,
  maskPoints,
  muxAudio,
  padClip,
  prepareClip,
  probeVideo,
  referenceSheet,
} from "@/lib/recast/media"
import { recastMissing } from "@/lib/recast/models"
import {
  animatePrompt,
  autoKeyframePrompt,
  autoPlan,
  autoVideoPrompt,
  restyleKeyframePrompt,
  restyleSlots,
  restyleTextPrompt,
  restyleUsesKeyframe,
  restyleVideoPrompt,
  swapPrompt,
  targetRefs,
} from "@/lib/recast/prompts"
import {
  MAX_SECONDS,
  MIN_SECONDS,
  paddedLength,
  upscaleChunk,
  upscaleSize,
  WINDOW,
  windowKeeps,
  windowLength,
  windowStarts,
  workingSize,
} from "@/lib/recast/sizes"
import {
  isRecastId,
  listProjects,
  projectDir,
  projectFile,
  readProject,
  removeFiles,
  updateProject,
} from "@/lib/recast/store"
import type { Pending, Recast, Ref, Run, RunSettings, Task } from "@/lib/recast/types"
import { remakeNeedsSecondServer } from "@/lib/remake/worker"

/**
 * Recast's worker: one task at a time across all projects (oldest first), in
 * this app process (started from instrumentation.ts). Prepare is ffmpeg on
 * the CPU; mask, keyframe and generate run graphs on the second ComfyUI
 * (:8190; SAM2, Qwen-Image-Edit, VACE, Wan2.2-Animate, SeedVR2), started with
 * startQwen and stopped with stopQwen only when no Recast task is queued, Scene
 * Remake has nothing queued for that server, and nobody waits for the GPU
 * to run H3. GPU tasks hold the GPU lock the other workers take.
 *
 * Every ComfyUI prompt id is written to the project before it is followed, and
 * every finished window is a file, so after an app restart a run carries on
 * where it was: finished windows are kept, a prompt ComfyUI still has is
 * followed again, one it lost is submitted again.
 */

const CLIENT_ID = "openstudio-recast"
const IDLE_POLL_MS = 2000
const STATUS_POLL_MS = Number(process.env.OPENSTUDIO_RECAST_POLL_MS ?? 3000)
/** Resident GB of our :8190 server above which it is restarted before SeedVR2 (a fresh one holds ~3 GB). */
const SEEDVR2_RESTART_ABOVE_GB = 6
const START_TIMEOUT_MS = 2 * 60 * 60 * 1000
const MASK_TIMEOUT_MS = 30 * 60 * 1000
const KEYFRAME_TIMEOUT_MS = 30 * 60 * 1000
const WINDOW_TIMEOUT_MS = 60 * 60 * 1000
const UPSCALE_TIMEOUT_MS = 60 * 60 * 1000
/** An app restart picks a running task up again at most this often. */
const MAX_RESTARTS = 2
/** Grow the character mask for Wan2.2-Animate (tuned: 24; ~/reel-match/cloud/tune/TUNING.md). */
const ANIMATE_EXPAND = 24

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const seconds = (since: number) => Math.round((Date.now() - since) / 100) / 10

class CancelledError extends Error {
  constructor() {
    super("Stopped on request.")
  }
}

class LostError extends Error {
  constructor() {
    super("Lost: the Recast ComfyUI restarted while this was queued or running (it may have run out of memory). Try again.")
  }
}

/** GPU lock holders that run H3 on the shared ComfyUI: they need the :8190 server gone. */
const usesH3 = (who: string) => who === "generation" || who === "remake: render"

/** Model families on :8190; switching family frees the previous one first (RAM). */
type Family = "sam2" | "qwen" | "vace" | "animate" | "seedvr2"

type Step = (text: string) => void

/** What one task is working on (for pending prompts and cancels). */
type Job = { id: string; task: Task; runId?: string; step: Step }

class RecastWorker {
  private wakeUp?: () => void
  private family?: Family
  current?: { projectId: string; taskId: string; promptId?: string }

  async start() {
    await this.recover().catch((error) => log.error("Recast recovery failed", { error }))
    void this.loop()
  }

  wake() {
    this.wakeUp?.()
  }

  /** After a restart: running tasks are queued again (finished windows are kept); a leftover server is stopped. */
  private async recover() {
    for (const project of await listProjects()) {
      if (!project.tasks.some((task) => task.status === "running")) continue
      await updateProject(project.id, (p) => {
        for (const task of p.tasks) {
          if (task.status !== "running") continue
          const run = task.runId ? p.runs.find((candidate) => candidate.id === task.runId) : undefined
          const restarts = (task.restarts ?? 0) + 1
          if (restarts > MAX_RESTARTS || task.cancelRequested) {
            task.status = task.cancelRequested ? "cancelled" : "error"
            task.error = task.cancelRequested ? undefined : "Interrupted by app restarts; run it again."
            task.endedAt = Date.now()
            if (run) {
              run.status = task.status
              run.error = task.error
              run.endedAt = Date.now()
            }
          } else {
            task.status = "queued"
            task.restarts = restarts
            if (run) run.status = "queued"
          }
        }
      })
      log.info("Recast tasks picked up again after a restart", { recast: project.id })
    }
    if ((await qwenOurs()) && !(await this.gpuTaskQueued()) && !(await remakeNeedsSecondServer())) await stopQwen()
  }

  private async loop() {
    for (;;) {
      try {
        const next = await this.nextTask()
        if (next) await this.run(next.project, next.task)
      } catch (error) {
        log.error("Recast worker tick failed", { error })
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, IDLE_POLL_MS)
        this.wakeUp = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
  }

  /** The oldest queued task of all projects. */
  async nextTask() {
    let best: { project: Recast; task: Task } | undefined
    for (const project of await listProjects()) {
      for (const task of project.tasks) {
        if (task.status === "queued" && (!best || task.createdAt < best.task.createdAt)) best = { project, task }
      }
    }
    return best
  }

  /** Is a Recast task that uses the :8190 server queued? */
  private async gpuTaskQueued() {
    for (const project of await listProjects()) {
      if (project.tasks.some((task) => task.status === "queued" && task.action !== "prepare")) return true
    }
    return false
  }

  private async run(project: Recast, task: Task) {
    const id = project.id
    this.current = { projectId: id, taskId: task.id }
    const step: Step = (text) => setStep(task.id, text)
    const job: Job = { id, task, runId: task.runId, step }
    try {
      await patchTask(id, task.id, { status: "running", startedAt: task.startedAt ?? Date.now(), error: undefined })
      step("Starting")
      switch (task.action) {
        case "prepare":
          await prepare(id, step)
          break
        case "mask":
          await this.mask(job)
          break
        case "keyframe":
          await this.keyframeTask(job)
          break
        case "generate":
          await this.generate(job)
          break
      }
      await patchTask(id, task.id, { status: "done", endedAt: Date.now(), pending: undefined })
      log.info("Recast task done", { recast: id, action: task.action, run: task.runId })
    } catch (error) {
      const message = error instanceof Error ? error.message : "The step failed."
      const cancelled = error instanceof CancelledError
      log[cancelled ? "info" : "error"]("Recast task ended", { recast: id, action: task.action, error: message })
      await updateProject(id, (p) => {
        const current = p.tasks.find((candidate) => candidate.id === task.id)
        if (current) {
          current.status = cancelled ? "cancelled" : "error"
          current.error = cancelled ? undefined : message
          current.endedAt = Date.now()
          current.pending = undefined
        }
        const run = task.runId ? p.runs.find((candidate) => candidate.id === task.runId) : undefined
        if (run) {
          run.status = cancelled ? "cancelled" : "error"
          run.error = cancelled ? undefined : message
          run.endedAt = Date.now()
          run.pending = undefined
        }
      }).catch(() => undefined)
    } finally {
      clearStep(task.id)
      this.current = undefined
    }
  }

  private async checkCancel(job: Job) {
    const project = await readProject(job.id)
    const task = project?.tasks.find((candidate) => candidate.id === job.task.id)
    if (!task || task.cancelRequested) throw new CancelledError()
  }

  // ------------------------------------------------------------- the server

  /** Holds the GPU, makes sure :8190 is up, and decides afterwards whether to keep it. */
  private onServer<T>(who: string, job: Job, work: () => Promise<T>) {
    return withGpu(`recast: ${who}`, async () => {
      // What another holder left loaded is not known: start from free memory.
      this.family = undefined
      try {
        return await work()
      } finally {
        await this.releaseServer(job.step).catch((error) => log.warn("Stopping the Recast ComfyUI failed", { error }))
      }
    })
  }

  /** Before each ComfyUI job: give way to H3 work on the shared ComfyUI, start :8190, free a different model family. */
  private async ready(job: Job, family: Family, label: string) {
    // After VACE, ComfyUI kept ~13 GB even when told to unload, and SeedVR2's 1080p part took it to 20 GB
    // (5.5 GB left on 2026-12-21); on a fresh server the same part peaked at 13.6 GB. Restart ours first.
    if (family === "seedvr2" && this.family !== "seedvr2") {
      const resident = await qwenResidentGb()
      if (resident !== undefined && resident > SEEDVR2_RESTART_ABOVE_GB) {
        job.step(`${label}: restarting the Recast ComfyUI to give back ${resident.toFixed(0)} GB of RAM`)
        await stopQwen()
        this.family = undefined
      }
    }
    await this.serverUp(job, label)
    if (this.family !== family) {
      if (await freeIfIdle(QWEN_URL).catch(() => false)) log.info("Freed the Recast ComfyUI's models", { next: family })
      this.family = family
    }
  }

  /** Gives way to H3 work on the shared ComfyUI and makes sure :8190 is up (uploads need it too). */
  private async serverUp(job: Job, label: string) {
    await this.checkCancel(job)
    if ((await qwenUp()) && (await h3QueueLength()) > 0 && (await qwenOurs())) {
      job.step(`${label}: H3 jobs arrived on the shared ComfyUI; stopping the Recast ComfyUI until they finish`)
      await stopQwen()
      this.family = undefined
    }
    if (!(await qwenUp())) {
      await startQwen((text) => job.step(`${label}: ${text}`), Date.now() + START_TIMEOUT_MS, "the Recast ComfyUI")
      this.family = undefined
    }
  }

  /**
   * Stops :8190 unless more Recast work is queued or Scene Remake needs it, and
   * always when an H3 job waits for the GPU (they must not be loaded together).
   */
  private async releaseServer(step: Step) {
    if (!(await qwenOurs())) return
    const h3Waiting = gpuWaiting().some(usesH3)
    const keep = !h3Waiting && ((await this.gpuTaskQueued()) || (await remakeNeedsSecondServer()))
    if (keep) return
    step("Stopping the Recast ComfyUI")
    await stopQwen()
    this.family = undefined
  }

  /**
   * Submits a graph (or follows the prompt recorded for this place before a
   * restart) and waits for its files. A cancel takes it off the queue, or
   * interrupts it if it is ours and running.
   */
  private async runPrompt(job: Job, key: Omit<Pending, "promptId">, graph: Graph, timeoutMs: number, label: string) {
    const project = await requireProject(job.id)
    const known = job.runId
      ? (() => {
          const pending = project.runs.find((run) => run.id === job.runId)?.pending
          return pending && pending.kind === key.kind && pending.pass === key.pass && pending.window === key.window
            ? pending.promptId
            : undefined
        })()
      : project.tasks.find((task) => task.id === job.task.id)?.pending?.promptId
    let promptId: string | undefined
    if (known) {
      const state = await promptState(known, QWEN_URL).catch(() => undefined)
      if (state && state.state !== "missing") {
        promptId = known
        log.info("Following a Recast prompt submitted before the restart", { recast: job.id, promptId })
      } else {
        log.warn("A Recast prompt from before the restart is gone; submitting it again", { recast: job.id, promptId: known })
      }
    }
    if (!promptId) {
      promptId = await submit(graph, CLIENT_ID, QWEN_URL)
      const submitted = promptId
      await updateProject(job.id, (p) => {
        if (job.runId) {
          const run = p.runs.find((candidate) => candidate.id === job.runId)
          if (run) run.pending = { promptId: submitted, ...key }
        } else {
          const task = p.tasks.find((candidate) => candidate.id === job.task.id)
          if (task) task.pending = { promptId: submitted }
        }
      })
      log.info("Submitted a Recast graph", { recast: job.id, run: job.runId, promptId, ...key })
    }
    if (this.current) this.current.promptId = promptId
    const id = promptId
    try {
      return await waitPrompt(id, Date.now() + timeoutMs, (text) => job.step(`${label}: ${text}`), async (state) => {
        const latest = await readProject(job.id)
        if (!latest?.tasks.find((task) => task.id === job.task.id)?.cancelRequested) return
        if (state === "queued") await dequeue(id, QWEN_URL)
        else if (state === "running") await interruptOurs(id, QWEN_URL).catch(() => false)
        throw new CancelledError()
      })
    } finally {
      await updateProject(job.id, (p) => {
        if (job.runId) {
          const run = p.runs.find((candidate) => candidate.id === job.runId)
          if (run?.pending?.promptId === id) run.pending = undefined
        } else {
          const task = p.tasks.find((candidate) => candidate.id === job.task.id)
          if (task?.pending?.promptId === id) task.pending = undefined
        }
      }).catch(() => undefined)
      if (this.current) this.current.promptId = undefined
    }
  }

  /** Reads one output of a finished prompt into a project file; removes all its outputs from ComfyUI. */
  private async collect(job: Job, files: OutputFile[], base: string, relative: string, suffix = "") {
    const output = pickOutput(files, base, suffix)
    if (!output) throw new Error(`ComfyUI finished without the expected file (${base}${suffix}).`)
    const body = await readOutput(output, QWEN_URL)
    await mkdir(path.dirname(projectFile(job.id, relative)), { recursive: true })
    await writeFile(projectFile(job.id, relative), body)
    return output
  }

  /** Uploads a project picture to :8190 under a stable name; returns the LoadImage name. */
  private async upload(job: Job, relative: string, name: string) {
    // Reference pictures go up before the first window; the server may not be running yet.
    await this.serverUp(job, "Uploading")
    const extension = path.extname(relative).slice(1).toLowerCase() || "png"
    return uploadImage(
      await readFile(projectFile(job.id, relative)),
      `${name}.${extension}`,
      extension === "jpg" || extension === "jpeg" ? "image/jpeg" : `image/${extension}`,
      QWEN_URL
    )
  }

  // ------------------------------------------------------------------ mask

  private async mask(job: Job) {
    const project = await requireProject(job.id)
    const target = project.targets.find((candidate) => candidate.id === job.task.targetId)
    if (!target) throw new Error("This target no longer exists.")
    if (!project.work) throw new Error("Prepare the clip first.")
    if (!target.points.length) throw new Error("Click the target on the first frame first.")
    await requireInstalled("vace")
    const points = target.points.map((point) => ({ ...point }))
    const negative = target.negative.map((point) => ({ ...point }))
    const base = `recast_${job.id.slice(0, 8)}_${target.id}_track`
    await this.onServer("tracking", job, async () => {
      await this.ready(job, "sam2", "Tracking")
      const graph = buildMaskGraph({
        video: projectFile(job.id, "work.mp4"),
        points,
        negative,
        prefix: `openstudio/${base}`,
      })
      const files = await this.runPrompt(job, { kind: "mask", pass: 0, window: 0 }, graph, MASK_TIMEOUT_MS, "Tracking")
      try {
        const file = `masks/${target.id}_mask.mp4`
        const overlay = `masks/${target.id}_overlay.mp4`
        await this.collect(job, files, base, file, "_mask")
        await this.collect(job, files, base, overlay, "_overlay")
        const frames = await countFrames(projectFile(job.id, file))
        await updateProject(job.id, (p) => {
          const current = p.targets.find((candidate) => candidate.id === target.id)
          if (current) current.mask = { file, overlay, at: Date.now(), points, negative, frames }
        })
      } finally {
        await removeSideFiles({ outputs: files }).catch(() => undefined)
      }
    })
  }

  // -------------------------------------------------------------- keyframes

  /** The restyle keyframe (preview, re-roll): Qwen-Image-Edit on the first frame. */
  private async keyframeTask(job: Job) {
    const project = await requireProject(job.id)
    if (!project.work || !project.first) throw new Error("Prepare the clip first.")
    if (!project.consent) throw new Error(CONSENT)
    const seed = randomSeed()
    const file = `keyframes/key_${seed}.png`
    const settings = settingsOf(project)
    const result = await this.onServer("keyframe", job, () =>
      this.makeKeyframe(job, "restyle", settings, project.refs, seed, file, `recast_${job.id.slice(0, 8)}_key`)
    )
    let previous: string | undefined
    await updateProject(job.id, (p) => {
      previous = p.keyframe?.file
      p.keyframe = { file, seed, prompt: result.prompt, at: Date.now(), source: "qwen" }
    })
    if (previous && previous !== file) await removeFiles(job.id, [previous])
  }

  /** One Qwen-Image-Edit keyframe (restyle or auto recipe) into `relative`. Call inside onServer. */
  private async makeKeyframe(
    job: Job,
    recipe: "restyle" | "auto",
    settings: Pick<RunSettings, "prompt" | "style" | "styleRef" | "scene" | "cast">,
    refs: Ref[],
    seed: number,
    relative: string,
    base: string
  ) {
    await this.ready(job, "qwen", "Keyframe")
    job.step("Keyframe: sending the pictures")
    // Reference sheets are made next to the keyframe (keyframes/ may not exist yet).
    await mkdir(path.dirname(projectFile(job.id, relative)), { recursive: true })
    const made: string[] = []
    try {
      // Image slots 2 and 3: a sheet (or single picture) and a style or place picture.
      const pictures: string[] = []
      const sheetOf = async (list: Ref[], name: string) => {
        if (list.length === 1) return list[0].file
        const sheet = `${path.dirname(relative)}/${name}_${seed}.png`
        await referenceSheet(list.map((ref) => projectFile(job.id, ref.file)), projectFile(job.id, sheet))
        made.push(sheet)
        return sheet
      }
      let prompt: string
      if (recipe === "restyle") {
        const slots = restyleSlots(settings, refs)
        if (slots.cast.length) pictures.push(await sheetOf(slots.cast, "cast"))
        if (slots.stylePicture) pictures.push(slots.stylePicture.file)
        prompt = restyleKeyframePrompt(settings, refs)
      } else {
        const plan = autoPlan(refs)
        if (plan.sheet.length) pictures.push(await sheetOf(plan.sheet, "sheet"))
        if (plan.third) pictures.push(plan.third.file)
        prompt = autoKeyframePrompt(refs, settings.prompt)
      }
      const image = await this.upload(job, "first.png", `${base}_frame`)
      const names: string[] = []
      for (const [index, picture] of pictures.entries()) names.push(await this.upload(job, picture, `${base}_ref${index + 2}`))
      const graph = buildQwenEditGraph({ image, refs: names, prompt, seed, name: base }, await qwenFeatures())
      const files = await this.runPrompt(job, { kind: "keyframe", pass: 0, window: 0 }, graph, KEYFRAME_TIMEOUT_MS, "Keyframe")
      try {
        await this.collect(job, files, base, relative)
      } finally {
        await removeSideFiles({ inputs: [image, ...names], outputs: files }).catch(() => undefined)
      }
      return { prompt }
    } finally {
      await removeFiles(job.id, made)
    }
  }

  // --------------------------------------------------------------- generate

  private async generate(job: Job) {
    const project = await requireProject(job.id)
    const run = project.runs.find((candidate) => candidate.id === job.runId)
    if (!run) throw new Error("This run was deleted.")
    const work = project.work
    if (!work) throw new Error("Prepare the clip first.")
    if (!project.consent) throw new Error(CONSENT)
    const settings = run.settings
    for (const ref of settings.refs) {
      if (!(await stat(projectFile(job.id, ref.file)).catch(() => null))) throw new Error(`The reference picture "${ref.name || ref.kind}" was deleted.`)
    }
    if (run.mode === "swap") {
      const problem = swapProblem(project, settings)
      if (problem) throw new Error(problem)
    }
    await requireInstalled("vace")
    if (run.resolution !== "480p") await requireInstalled("upscale")
    if (run.mode === "swap" && settings.targets.some((target) => target.engine === "animate")) await requireInstalled("animate")

    const starts = windowStarts(work.frames)
    const passes = run.mode === "swap" ? settings.targets.length : 1
    const dir = `runs/${run.id}`
    await mkdir(projectDir(job.id) + `/${dir}`, { recursive: true })
    await setRun(job.id, run.id, (r) => {
      r.status = "running"
      r.startedAt ??= Date.now()
      r.windows = starts.length
      r.passes = passes
      r.error = undefined
    })
    const timings: Record<string, number> = { ...run.timings }
    const tag = `recast_${job.id.slice(0, 8)}_${run.id.slice(0, 8)}`

    let final = ""
    await this.onServer("generate", job, async () => {
      if (run.mode === "restyle" || run.mode === "auto") {
        const keyframe = `${dir}/keyframe.png`
        // A restyle with only a style/scene/prompt has no keyframe: VACE paints window 1 from the prompt.
        const textOnly =
          run.mode === "restyle" &&
          !(await exists(job.id, keyframe)) &&
          !restyleUsesKeyframe(settings, settings.refs, Boolean((await requireProject(job.id)).keyframe))
        if (!textOnly && !(await exists(job.id, keyframe))) {
          const started = Date.now()
          const current = await requireProject(job.id)
          if (run.mode === "restyle" && current.keyframe && (await exists(job.id, current.keyframe.file))) {
            await copyFile(projectFile(job.id, current.keyframe.file), projectFile(job.id, keyframe))
          } else {
            const seed = run.mode === "auto" ? run.seed : randomSeed()
            const { prompt } = await this.makeKeyframe(job, run.mode, settings, settings.refs, seed, keyframe, `${tag}_key`)
            timings.keyframe = seconds(started)
            // A restyle keyframe made here becomes the project's, so the next versions use it too.
            if (run.mode === "restyle" && !current.keyframe) {
              const file = `keyframes/key_${seed}.png`
              await mkdir(path.dirname(projectFile(job.id, file)), { recursive: true })
              await copyFile(projectFile(job.id, keyframe), projectFile(job.id, file))
              await updateProject(job.id, (p) => {
                p.keyframe ??= { file, seed, prompt, at: Date.now(), source: "qwen" }
              })
            }
          }
          await setRun(job.id, run.id, (r) => void (r.keyframe = keyframe))
        }
        final = `${dir}/pass1.mp4`
        if (!(await exists(job.id, final))) {
          const started = Date.now()
          const prompt = textOnly
            ? restyleTextPrompt(settings)
            : run.mode === "restyle"
              ? restyleVideoPrompt(settings, settings.refs)
              : autoVideoPrompt(settings.refs, settings.prompt)
          const image = textOnly ? undefined : await this.upload(job, keyframe, `${tag}_first`)
          // Restyle with characters: their picture (or a sheet of them) also goes to VACE as its reference
          // image, so their look does not drift over the clip.
          const cast = run.mode === "restyle" ? restyleSlots(settings, settings.refs).cast : []
          let castName: string | undefined
          const castSheet = `${dir}/cast_sheet.png`
          try {
            if (cast.length) {
              let castFile = cast[0].file
              if (cast.length > 1) {
                await referenceSheet(cast.map((ref) => projectFile(job.id, ref.file)), projectFile(job.id, castSheet))
                castFile = castSheet
              }
              castName = await this.upload(job, castFile, `${tag}_cast`)
            }
            await this.windows(job, run, 1, "work.mp4", final, starts, work.frames, "vace", async (window) =>
              buildRestyleGraph({
                video: projectFile(job.id, window.input),
                width: work.width,
                height: work.height,
                frames: window.length,
                ...(window.prev
                  ? { prev: projectFile(job.id, window.prev), prevFrames: WINDOW, overlap: window.keep }
                  : image
                    ? { first: image }
                    : {}),
                // Text-only: the strict edges of the engine test that worked; soft edges were drawn as glowing lines.
                control: textOnly || settings.structure !== "loose" ? "canny" : "soft",
                ...(castName ? { ref: castName } : {}),
                prompt,
                seed: run.seed,
                prefix: `openstudio/${window.base}`,
              })
            )
          } finally {
            await removeSideFiles({ inputs: [image, castName].filter((name): name is string => Boolean(name)) }).catch(() => undefined)
            await removeFiles(job.id, [castSheet])
          }
          timings.pass1 = seconds(started)
          await setRun(job.id, run.id, (r) => void (r.timings = { ...timings }))
        }
      } else {
        let input = "work.mp4"
        for (const [index, target] of settings.targets.entries()) {
          const pass = index + 1
          const output = `${dir}/pass${pass}.mp4`
          if (!(await exists(job.id, output))) {
            const started = Date.now()
            await this.swapPass(job, run, pass, target, input, output, starts, work)
            timings[`pass${pass}`] = seconds(started)
            await setRun(job.id, run.id, (r) => void (r.timings = { ...timings }))
          }
          input = output
        }
        final = input
      }

      if (run.resolution !== "480p") {
        const upscaled = `${dir}/upscaled.mp4`
        if (!(await exists(job.id, upscaled))) {
          const started = Date.now()
          await this.upscale(job, run, final, upscaled, work)
          timings.upscale = seconds(started)
          await setRun(job.id, run.id, (r) => void (r.timings = { ...timings }))
        }
        final = upscaled
      }
    })

    // Sound and the compare video (CPU).
    const started = Date.now()
    job.step("Adding the sound and making the compare video")
    const result = `${dir}/result.mp4`
    const compare = `${dir}/compare.mp4`
    const latest = await requireProject(job.id)
    const audio = latest.audio ? projectFile(job.id, latest.audio) : undefined
    await muxAudio(projectFile(job.id, final), audio, projectFile(job.id, result))
    const info = await probeVideo(projectFile(job.id, result), { countFrames: true })
    await compareVideo(projectFile(job.id, "work.mp4"), projectFile(job.id, result), audio, projectFile(job.id, compare), Math.min(720, info.height))
    timings.export = seconds(started)
    await setRun(job.id, run.id, (r) => {
      r.status = "done"
      r.endedAt = Date.now()
      r.pass = undefined
      r.window = undefined
      r.timings = timings
      r.output = { file: result, compare, width: info.width, height: info.height, seconds: info.frames / 16, frames: info.frames }
    })
  }

  /** One swap target over the whole clip: VACE windows on its mask, or Wan2.2-Animate windows from its points. */
  private async swapPass(
    job: Job,
    run: Run,
    pass: number,
    target: RunSettings["targets"][number],
    input: string,
    output: string,
    starts: number[],
    work: NonNullable<Recast["work"]>
  ) {
    const dir = `runs/${run.id}`
    const tag = `recast_${job.id.slice(0, 8)}_${run.id.slice(0, 8)}_p${pass}`
    const project = await requireProject(job.id)
    const mask = project.targets.find((candidate) => candidate.id === target.id)?.mask
    if (!mask) throw new Error(`Track "${target.label || target.kind}" again: its mask is gone.`)
    const refs = targetRefs(target, run.settings.refs)
    const made: string[] = []
    let refName: string | undefined
    try {
      let refFile = refs[0].file
      if (refs.length > 1) {
        refFile = `${dir}/pass${pass}_sheet.png`
        await referenceSheet(refs.map((ref) => projectFile(job.id, ref.file)), projectFile(job.id, refFile))
        made.push(refFile)
      }
      refName = await this.upload(job, refFile, `${tag}_ref`)

      if (target.engine === "animate") {
        const prompt = animatePrompt(target, run.settings.refs)
        await this.windows(job, run, pass, input, output, starts, work.frames, "animate", async (window) => {
          // Window 1 from the clicked points; later windows from points inside the tracked mask at their first frame.
          const points = window.index === 0 ? target.points : await maskPoints(projectFile(job.id, mask.file), window.start, work.width, work.height)
          if (!points.length) return undefined
          return buildWanAnimateGraph({
            video: projectFile(job.id, window.input),
            frames: window.length,
            ref: refName!,
            prompt,
            seed: run.seed,
            width: work.width,
            height: work.height,
            name: window.base,
            points,
            negative: window.index === 0 ? target.negative : undefined,
            expand: ANIMATE_EXPAND,
            continueVideo: window.prev ? projectFile(job.id, window.prev) : undefined,
            overlap: window.keep,
            pasteBack: true,
          })
        })
      } else {
        // The mask padded like the last window, read with skip/cap per window.
        const padded = `${dir}/pass${pass}_mask.mp4`
        const length = paddedLength(work.frames)
        if (!(await exists(job.id, padded))) await padClip(projectFile(job.id, mask.file), projectFile(job.id, padded), mask.frames, length)
        made.push(padded)
        const prompt = swapPrompt(target, run.settings.refs)
        await this.windows(job, run, pass, input, output, starts, work.frames, "vace", async (window) =>
          buildSwapGraph({
            video: projectFile(job.id, window.input),
            maskVideo: projectFile(job.id, padded),
            maskSkip: window.start,
            width: work.width,
            height: work.height,
            frames: window.length,
            ref: refName,
            invert: target.kind === "location",
            ...(window.prev ? { prev: projectFile(job.id, window.prev), prevFrames: WINDOW, overlap: window.keep } : {}),
            prompt,
            seed: run.seed,
            prefix: `openstudio/${window.base}`,
          })
        )
      }
    } finally {
      if (refName) await removeSideFiles({ inputs: [refName] }).catch(() => undefined)
      await removeFiles(job.id, made)
    }
  }

  /**
   * The windows of one pass: each cut from `input` (the last one padded),
   * run, kept as runs/<run>/pass<p>_w<k>.mp4, then joined into `output` (window
   * 1 whole, later windows without their 5 kept frames, cut to the clip's
   * frames). Finished windows are skipped (after a restart). `build` returns
   * undefined to keep a window as it is (nobody to replace in it).
   */
  private async windows(
    job: Job,
    run: Run,
    pass: number,
    input: string,
    output: string,
    starts: number[],
    frames: number,
    family: Family,
    build: (window: { index: number; start: number; keep: number; length: number; input: string; prev?: string; base: string }) => Promise<Graph | undefined>
  ) {
    const dir = `runs/${run.id}`
    const outputs: string[] = []
    const keeps = windowKeeps(starts)
    const length = windowLength(frames)
    const label = (k: number) => `${run.passes > 1 ? `Pass ${pass}/${run.passes} · ` : ""}window ${k + 1}/${starts.length}`
    for (const [index, start] of starts.entries()) {
      const out = `${dir}/pass${pass}_w${index + 1}.mp4`
      outputs.push(out)
      if ((await exists(job.id, out)) && (await countFrames(projectFile(job.id, out)).catch(() => 0)) === length) continue
      await this.checkCancel(job)
      await setRun(job.id, run.id, (r) => {
        r.pass = pass
        r.window = index + 1
      })
      const windowInput = `${dir}/pass${pass}_w${index + 1}_in.mp4`
      // Kept after a restart: a prompt that is still running reads it.
      if ((await countFrames(projectFile(job.id, windowInput)).catch(() => 0)) !== length) {
        job.step(`${label(index)}: cutting`)
        await cutFrames(projectFile(job.id, input), projectFile(job.id, windowInput), start, Math.min(length, frames - start), length)
      }
      try {
        const base = `recast_${job.id.slice(0, 8)}_${run.id.slice(0, 8)}_p${pass}w${index + 1}`
        const graph = await build({ index, start, keep: keeps[index], length, input: windowInput, prev: index ? outputs[index - 1] : undefined, base })
        if (!graph) {
          job.step(`${label(index)}: nothing to replace here; keeping the clip`)
          await copyFile(projectFile(job.id, windowInput), projectFile(job.id, out))
          continue
        }
        await this.ready(job, family, label(index))
        const files = await this.runPrompt(job, { kind: "window", pass, window: index + 1 }, graph, WINDOW_TIMEOUT_MS, label(index))
        try {
          await this.collect(job, files, base, out)
        } finally {
          await removeSideFiles({ outputs: files }).catch(() => undefined)
        }
      } finally {
        await removeFiles(job.id, [windowInput])
      }
    }
    job.step(`${run.passes > 1 ? `Pass ${pass}/${run.passes}: ` : ""}joining ${starts.length} window${starts.length === 1 ? "" : "s"}`)
    await joinWindows(outputs.map((file) => projectFile(job.id, file)), projectFile(job.id, output), keeps, frames)
  }

  /** SeedVR2 to 720p / 1080p, in parts of 81 (720p) or 41 (1080p) frames, each padded to Wan's 4k+1 grid, joined back. */
  private async upscale(job: Job, run: Run, input: string, output: string, work: NonNullable<Recast["work"]>) {
    const dir = `runs/${run.id}`
    const size = upscaleSize(work.width, work.height, run.resolution as "720p" | "1080p")
    const parts: string[] = []
    const counts: number[] = []
    const chunk = upscaleChunk(run.resolution)
    const total = Math.ceil(work.frames / chunk)
    for (let index = 0; index < total; index++) {
      const start = index * chunk
      const count = Math.min(chunk, work.frames - start)
      const length = count + ((4 - ((count - 1) % 4)) % 4)
      const out = `${dir}/up${index + 1}.mp4`
      parts.push(out)
      counts.push(count)
      if ((await exists(job.id, out)) && (await countFrames(projectFile(job.id, out)).catch(() => 0)) >= count) continue
      const label = `Upscale to ${run.resolution} · part ${index + 1}/${total}`
      await setRun(job.id, run.id, (r) => {
        r.pass = undefined
        r.window = undefined
      })
      const partInput = `${dir}/up${index + 1}_in.mp4`
      if ((await countFrames(projectFile(job.id, partInput)).catch(() => 0)) !== length) {
        job.step(`${label}: cutting`)
        await cutFrames(projectFile(job.id, input), projectFile(job.id, partInput), start, count, length)
      }
      try {
        const base = `recast_${job.id.slice(0, 8)}_${run.id.slice(0, 8)}_up${index + 1}`
        const graph = buildUpscaleGraph({
          video: projectFile(job.id, partInput),
          sourceHeight: work.height,
          height: size.height,
          seed: run.seed,
          prefix: `openstudio/${base}`,
        })
        await this.ready(job, "seedvr2", label)
        const files = await this.runPrompt(job, { kind: "upscale", pass: 0, window: index + 1 }, graph, UPSCALE_TIMEOUT_MS, label)
        try {
          await this.collect(job, files, base, out)
        } finally {
          await removeSideFiles({ outputs: files }).catch(() => undefined)
        }
      } finally {
        await removeFiles(job.id, [partInput])
      }
    }
    job.step(`Upscale to ${run.resolution}: joining`)
    await concatClips(parts.map((file) => projectFile(job.id, file)), counts, projectFile(job.id, output))
    await removeFiles(job.id, parts)
  }
}

// ---------------------------------------------------------------- helpers

const CONSENT = "Tick the box that you may use this clip and that the replacements are fictional characters or people who agreed."

function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}

async function requireProject(id: string) {
  const project = await readProject(id)
  if (!project) throw new Error("This recast no longer exists.")
  return project
}

async function requireInstalled(engine: "vace" | "upscale" | "animate") {
  const missing = (await recastMissing())[engine]
  if (missing.length) {
    const what = { vace: "Recast (VACE / SAM2)", upscale: "720p / 1080p (SeedVR2)", animate: "Body + face (Wan2.2-Animate)" }[engine]
    throw new Error(`${what} needs files the :8190 ComfyUI does not have: ${missing.join(", ")}.`)
  }
}

async function exists(id: string, relative: string) {
  return (await stat(projectFile(id, relative)).catch(() => null))?.isFile() ?? false
}

async function patchTask(id: string, taskId: string, patch: Partial<Task>) {
  await updateProject(id, (project) => {
    const task = project.tasks.find((candidate) => candidate.id === taskId)
    if (task) Object.assign(task, patch)
  })
}

async function setRun(id: string, runId: string, change: (run: Run) => void) {
  await updateProject(id, (project) => {
    const run = project.runs.find((candidate) => candidate.id === runId)
    if (run) change(run)
  })
}

/** The project's current settings, as a run records them. */
export function settingsOf(project: Recast): RunSettings {
  return {
    prompt: project.prompt,
    style: project.style,
    styleRef: project.styleRef,
    scene: project.scene,
    structure: project.structure,
    cast: [...project.cast],
    targets: project.targets.map((target) => {
      const { mask: _mask, ...rest } = target
      void _mask
      return structuredClone(rest)
    }),
    refs: project.refs.map((ref) => ({ ...ref })),
  }
}

const samePoints = (a: { x: number; y: number }[], b: { x: number; y: number }[]) =>
  a.length === b.length && a.every((point, index) => point.x === b[index].x && point.y === b[index].y)

/** Why a swap cannot run (or undefined): every target needs a reference and an up-to-date mask. */
export function swapProblem(project: Recast, settings: RunSettings) {
  if (!settings.targets.length) return "Add a target to swap first."
  for (const target of settings.targets) {
    const name = `"${target.label || target.kind}"`
    if (!targetRefs(target, settings.refs).length) return `Pick a reference picture for ${name}.`
    if (target.engine === "animate" && target.kind !== "character") return `Body + face works for characters only (${name}).`
    const mask = project.targets.find((candidate) => candidate.id === target.id)?.mask
    if (!mask) return `Track ${name} first.`
    if (!samePoints(mask.points, target.points) || !samePoints(mask.negative, target.negative)) {
      return `The points of ${name} changed since it was tracked: track it again.`
    }
    if (project.work && mask.frames !== project.work.frames) return `Track ${name} again: the clip changed.`
  }
  return undefined
}

/** The output of a prompt with this prefix (+ suffix): ComfyUI names it <prefix><suffix>_00001_.<ext>. */
function pickOutput(files: OutputFile[], base: string, suffix: string) {
  const pattern = new RegExp(`^${(base + suffix).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_\\d+_?\\.(mp4|webm|mov|mkv|png|jpg|webp)$`)
  return files.find((file) => pattern.test(file.filename))
}

/** Failed status checks in a row after which a server that is not running any more ends the wait. */
const DEAD_AFTER_FAILURES = 5

async function waitPrompt(promptId: string, deadline: number, step: Step, onPoll: (state: string) => Promise<void>): Promise<OutputFile[]> {
  let failures = 0
  while (Date.now() < deadline) {
    const state = await promptState(promptId, QWEN_URL).catch((error) => {
      log.warn("Recast ComfyUI status check failed", { error })
      return undefined
    })
    failures = state ? 0 : failures + 1
    // The server we started has exited (the kernel kills it when RAM runs out): say so now, not at the timeout.
    if (failures >= DEAD_AFTER_FAILURES && !(await qwenUp()) && !(await qwenOurs())) {
      throw new Error(
        "The Recast ComfyUI stopped in the middle of this step (usually: the PC ran out of RAM). See data/logs/qwen-comfy.log. Try again keeps the windows and parts already finished."
      )
    }
    if (state?.state === "done") return state.files
    if (state?.state === "failed") throw new Error(state.error)
    if (state?.state === "missing") throw new LostError()
    if (state) await onPoll(state.state)
    if (state?.state === "queued") {
      step(state.ahead > 0 ? `waiting for the GPU (${state.ahead} ${state.ahead === 1 ? "job" : "jobs"} ahead)` : "starting")
    } else if (state?.state === "running") {
      step("generating")
    }
    await sleep(STATUS_POLL_MS)
  }
  throw new Error("Timed out.")
}

/** Prepare: the working clip (16 fps, working size), its sound and first frame. Masks and the keyframe start over. */
async function prepare(id: string, step: Step) {
  const project = await requireProject(id)
  if (!project.source) throw new Error("Upload a clip first.")
  const { start, end } = project.trim
  const duration = end - start
  if (duration < MIN_SECONDS - 0.001 || duration > MAX_SECONDS + 0.001) {
    throw new Error(`The part to recast must be ${MIN_SECONDS}-${MAX_SECONDS} s long (it is ${duration.toFixed(2)} s).`)
  }
  if (end > project.source.duration + 0.05) throw new Error("The trim ends after the clip does.")
  const size = workingSize(project.source.width, project.source.height)
  step(`Cutting ${duration.toFixed(1)} s at 16 fps, ${size.width}x${size.height}`)
  const dir = projectDir(id)
  await rm(path.join(dir, "masks"), { recursive: true, force: true })
  await removeFiles(id, ["work.mp4", "audio.m4a", "first.png"])
  await prepareClip({
    source: projectFile(id, project.source.file),
    start,
    duration,
    ...size,
    work: projectFile(id, "work.mp4"),
    audio: project.source.hasAudio ? projectFile(id, "audio.m4a") : undefined,
    first: projectFile(id, "first.png"),
  })
  step("Counting frames")
  const frames = await countFrames(projectFile(id, "work.mp4"))
  let oldKeyframe: string | undefined
  await updateProject(id, (p) => {
    p.work = { file: "work.mp4", ...size, fps: 16, frames, seconds: frames / 16, start, end }
    p.audio = project.source!.hasAudio ? "audio.m4a" : undefined
    p.first = "first.png"
    // Made from the old clip: the masks (deleted above) and the keyframe.
    for (const target of p.targets) {
      target.mask = undefined
      target.points = target.points.filter((point) => point.x < size.width && point.y < size.height)
      target.negative = target.negative.filter((point) => point.x < size.width && point.y < size.height)
    }
    oldKeyframe = p.keyframe?.file
    p.keyframe = undefined
  })
  if (oldKeyframe) await removeFiles(id, [oldKeyframe])
}

const globalForRecast = globalThis as { __recastWorker?: RecastWorker }

export function startRecastWorker() {
  if (globalForRecast.__recastWorker) return
  globalForRecast.__recastWorker = new RecastWorker()
  void globalForRecast.__recastWorker.start()
  log.info("Recast worker started")
}

export function wakeRecastWorker() {
  globalForRecast.__recastWorker?.wake()
}

/** A task's live step, for the API. */
export function taskStep(taskId: string) {
  return getStep(taskId)
}

/** How many queued/running tasks of all projects are ahead of this project's first one. */
export async function queuePosition(projectId: string) {
  const all: { projectId: string; task: Task }[] = []
  for (const project of await listProjects()) {
    for (const task of project.tasks) {
      if (task.status === "queued" || task.status === "running") all.push({ projectId: project.id, task })
    }
  }
  all.sort((a, b) => (a.task.status === "running" ? -1 : b.task.status === "running" ? 1 : a.task.createdAt - b.task.createdAt))
  const first = all.findIndex((entry) => entry.projectId === projectId)
  return first < 0 ? 0 : first
}

/** Is this a run id the file and action routes may use? */
export function isRunId(value: unknown): value is string {
  return typeof value === "string" && isRecastId(value)
}
