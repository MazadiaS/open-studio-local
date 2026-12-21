import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import {
  buildH3DraftGraph,
  buildTwoPassJobA,
  buildTwoPassJobB,
  dequeue,
  freeIfIdle,
  getQueue,
  promptState,
  readOutput,
  submit,
  uploadImage,
  watchProgress,
  COMFY_URL,
  type Graph,
  type H3Request,
  type OutputFile,
} from "@/lib/local/comfy"
import { copyToInput, inputPath, outputPath, removeComfyFiles, uploadedPath } from "@/lib/local/comfy-files"
import { exportTwoPass } from "@/lib/local/export"
import { withGpu } from "@/lib/local/gpu-lock"
import { log } from "@/lib/local/log"
import { latentUpscaler } from "@/lib/local/quality"
import {
  buildQwenEditGraph,
  qwenFeatures,
  qwenOurs,
  qwenUp,
  removeSideFiles,
  startQwen,
  stopQwen,
  h3QueueLength,
  QWEN_URL,
} from "@/lib/local/qwen"
import { buildWanAnimateGraph, wanAnimateMissing, wanLength, WAN_FPS } from "@/lib/local/wan-animate"
import { clearStep, getStep, setStep } from "@/lib/local/steps"
import { keyframePrompt, keyframeRefs, motionPrompt, renderPrompt, shotCast } from "@/lib/remake/prompts"
import { availableRamGb, runHelper } from "@/lib/remake/python"
import { FPS, h3Length, matchSourceSize, shotFrames, twoPassRemakeSizes } from "@/lib/remake/sizes"
import {
  listProjects,
  projectDir,
  projectFile,
  readProject,
  removeFiles,
  updateProject,
} from "@/lib/remake/store"
import type { Remake, Shot, Take, Task } from "@/lib/remake/types"

/**
 * Scene Remake's worker: one task at a time across all projects (oldest
 * first), in this app process. Steps: download / trim / analyze run the CPU
 * helper; keyframe runs Qwen-Image-Edit on its own ComfyUI (:8190, started
 * and stopped here); render runs H3 on the shared ComfyUI ("re-animate") or
 * Wan2.2-Animate on the :8190 one ("motion transfer"); assemble is ffmpeg.
 * The GPU steps hold the GPU lock the generation worker also takes, so the
 * :8190 models and H3 are never loaded together. Tasks live in each project.json;
 * after an app restart a render whose ComfyUI prompt id was recorded is
 * followed again, anything else that was running is marked interrupted.
 */

const CLIENT_ID = "openstudio-remake"
const IDLE_POLL_MS = 2000
const STATUS_POLL_MS = 3000
const SHOT_TIMEOUT_MS = 90 * 60 * 1000
const TWO_PASS_TIMEOUT_MS = 4 * 60 * 60 * 1000
const KEYFRAME_TIMEOUT_MS = 30 * 60 * 1000
/** One Wan2.2-Animate pass (one character, one shot); its speed is not measured on this PC yet. */
const MOTION_PASS_TIMEOUT_MS = 2 * 60 * 60 * 1000
const FREE_SETTLE_MS = 10_000
/**
 * Free RAM (MemAvailable) required before a long CPU step (download, trim,
 * analyze, assemble) starts. H3 peaks at ~30 GB of the 32 GB, so a step that
 * starts with little headroom can tip the PC into an OOM that kills ComfyUI
 * (2026-12-20); the rule there is to wait while under 8 GB. The helper also
 * runs in its own memory cap (lib/remake/python.ts). Transcription itself
 * peaks at 2.24 GB (medium.en int8).
 */
const MIN_RAM_GB = Number(process.env.OPENSTUDIO_REMAKE_MIN_RAM_GB ?? 8)
const FREE_AFTER_JOB = process.env.OPENSTUDIO_FREE_AFTER_JOB !== "0"
/** As in our standalone H3 runner; "default" leaves ComfyUI's own choice. */
const H3_ATTENTION = process.env.OPENSTUDIO_H3_ATTENTION ?? "comfy kitchen attention"

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

class CancelledError extends Error {
  constructor() {
    super("Stopped on request.")
  }
}

class LostError extends Error {
  constructor() {
    super("Lost: ComfyUI restarted while this was queued or running (it may have run out of memory). Try again.")
  }
}

type Current = { projectId: string; taskId: string; promptId?: string; phase?: string; graph?: Graph }

class RemakeWorker {
  private wakeUp?: () => void
  current?: Current

  async start() {
    await this.recover().catch((error) => log.error("Remake recovery failed", { error }))
    watchProgress(CLIENT_ID, (event) => {
      const job = this.current
      if (!job?.promptId || (event.promptId && event.promptId !== job.promptId)) return
      if (event.node) {
        const entry = job.graph?.[event.node]
        if (entry?._meta?.title) job.phase = entry._meta.title
      }
      if (event.value !== undefined && event.max) {
        setStep(job.taskId, `${job.phase ?? "Generating"} · step ${event.value}/${event.max}`)
      }
    })
    void this.loop()
  }

  wake() {
    this.wakeUp?.()
  }

  /** After a restart: resume renders ComfyUI still has, fail other interrupted tasks, stop a leftover Qwen. */
  private async recover() {
    for (const project of await listProjects()) {
      if (!project.tasks.some((task) => task.status === "running")) continue
      await updateProject(project.id, (p) => {
        for (const task of p.tasks) {
          if (task.status !== "running") continue
          const resumable = task.action === "render" && p.shots.some((shot) => shot.pending)
          if (resumable) task.status = "queued"
          else {
            task.status = "error"
            task.error = "Interrupted: the app restarted while this was running. Run it again."
            task.endedAt = Date.now()
          }
        }
      })
    }
    if ((await qwenOurs()) && !(await this.nextTask())) await stopQwen()
  }

  private async loop() {
    for (;;) {
      try {
        const next = await this.nextTask()
        if (next) await this.run(next.project, next.task)
      } catch (error) {
        log.error("Remake worker tick failed", { error })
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
    let best: { project: Remake; task: Task } | undefined
    for (const project of await listProjects()) {
      for (const task of project.tasks) {
        if (task.status === "queued" && (!best || task.createdAt < best.task.createdAt)) best = { project, task }
      }
    }
    return best
  }

  private async run(project: Remake, task: Task) {
    const id = project.id
    this.current = { projectId: id, taskId: task.id }
    const step = (text: string) => setStep(task.id, text)
    try {
      await patchTask(id, task.id, { status: "running", startedAt: Date.now(), error: undefined })
      step("Starting")
      switch (task.action) {
        case "download":
          await download(id, task, step)
          break
        case "trim":
          await trim(id, task, step)
          break
        case "analyze":
          await analyze(id, task, step)
          break
        case "keyframe":
          await this.keyframes(id, task, step)
          break
        case "render":
          await this.renders(id, task, step)
          break
        case "assemble":
          await assemble(id, task, step)
          break
      }
      await patchTask(id, task.id, { status: "done", endedAt: Date.now() })
      log.info("Remake task done", { remake: id, action: task.action, shot: task.shot })
    } catch (error) {
      const message = error instanceof Error ? error.message : "The step failed."
      const cancelled = error instanceof CancelledError
      log[cancelled ? "info" : "error"]("Remake task ended", { remake: id, action: task.action, error: message })
      await patchTask(id, task.id, {
        status: cancelled ? "cancelled" : "error",
        error: cancelled ? undefined : message,
        endedAt: Date.now(),
      }).catch(() => undefined)
    } finally {
      clearStep(task.id)
      this.current = undefined
    }
  }

  private async checkCancel(id: string, taskId: string) {
    const project = await readProject(id)
    const task = project?.tasks.find((candidate) => candidate.id === taskId)
    if (!task || task.cancelRequested) throw new CancelledError()
  }

  // ------------------------------------------------------------ keyframes

  private async keyframes(id: string, task: Task, step: (text: string) => void) {
    const project = await requireProject(id)
    if (!project.analysis || !project.shots.length) throw new Error("Analyze the clip first.")
    if (!project.consent) {
      throw new Error("Tick the box that the replacements are fictional characters or people who agreed.")
    }
    const targets = project.shots.filter((shot) =>
      task.shot !== undefined ? shot.index === task.shot : !shot.keyframe
    )
    if (!targets.length) return

    // Shots with nobody to replace and no style keep their original frame (no GPU needed).
    const needsEdit = (shot: Shot) => shot.characters.length > 0 || project.style !== "none"
    for (const shot of targets.filter((candidate) => !needsEdit(candidate))) {
      await keepOriginalFrame(id, shot.index)
    }
    const edits = targets.filter(needsEdit)
    if (!edits.length) return

    const deadline = Date.now() + KEYFRAME_TIMEOUT_MS * edits.length
    await withGpu("remake: keyframes", async () => {
      try {
        for (const target of edits) {
          await this.checkCancel(id, task.id)
          // H3 work arrived on the shared ComfyUI: give the RAM back first.
          if ((await qwenUp()) && (await h3QueueLength()) > 0 && (await qwenOurs())) {
            step("H3 jobs arrived: stopping the Qwen editor until they finish")
            await stopQwen()
          }
          await startQwen(step, deadline)
          await this.editShot(id, target.index, step, `Keyframe ${target.index + 1}`)
        }
      } finally {
        // Keep the editor for a keyframe task right behind this one; otherwise give the RAM back.
        const next = await this.nextTask().catch(() => undefined)
        if (next?.task.action !== "keyframe" && (await qwenOurs())) {
          step("Stopping the Qwen editor")
          await stopQwen()
        }
      }
    })
  }

  private async editShot(id: string, index: number, step: (text: string) => void, label: string) {
    const project = await requireProject(id)
    const shot = project.shots[index]
    const prompt = keyframePrompt(project, shot)
    const refs = keyframeRefs(project, shot)
    const seed = Math.floor(Math.random() * 2 ** 31)
    const tag = `remake_${id.slice(0, 8)}_shot${String(index + 1).padStart(3, "0")}`

    step(`${label}: sending the frame`)
    const image = await uploadImage(
      await readFile(projectFile(id, shot.image)),
      `${tag}_frame.png`,
      "image/png",
      QWEN_URL
    )
    const refNames: string[] = []
    for (const [slot, ref] of refs.entries()) {
      const extension = ref.file.split(".").pop() ?? "png"
      refNames.push(
        await uploadImage(
          await readFile(projectFile(id, ref.file)),
          `${tag}_ref${slot + 2}.${extension}`,
          extension === "jpg" ? "image/jpeg" : `image/${extension}`,
          QWEN_URL
        )
      )
    }
    const graph = buildQwenEditGraph({ image, refs: refNames, prompt, seed, name: tag }, await qwenFeatures())
    const promptId = await submit(graph, CLIENT_ID, QWEN_URL)
    log.info("Submitted a keyframe edit", { remake: id, shot: index + 1, promptId, seed, refs: refNames.length })
    const files = await waitPrompt(promptId, QWEN_URL, Date.now() + KEYFRAME_TIMEOUT_MS, (text) =>
      step(`${label}: ${text}`)
    )
    const output = files.find((file) => file.filename.endsWith(".png")) ?? files[0]
    if (!output) throw new Error("The Qwen editor finished without an image.")
    const body = await readOutput(output, QWEN_URL)
    await removeSideFiles({ inputs: [image, ...refNames], outputs: files }).catch(() => undefined)
    const file = `keyframes/shot_${String(index + 1).padStart(3, "0")}_s${seed}.png`
    await mkdir(path.join(projectDir(id), "keyframes"), { recursive: true })
    await writeFile(projectFile(id, file), body)
    await replaceTake(id, index, "keyframe", { file, seed, prompt, at: Date.now(), source: "qwen" })
  }

  // --------------------------------------------------------------- renders

  private async renders(id: string, task: Task, step: (text: string) => void) {
    const project = await requireProject(id)
    if (!project.trimmed || !project.analysis) throw new Error("Analyze the clip first.")
    const targets = project.shots.filter((shot) =>
      task.shot !== undefined ? shot.index === task.shot : !shot.render || Boolean(shot.pending)
    )
    if (project.engine === "motion") return this.motionRenders(id, project, targets, task, step)
    const missing = targets.filter((shot) => !shot.keyframe)
    if (missing.length) {
      throw new Error(`Make the keyframe of shot ${missing.map((shot) => shot.index + 1).join(", ")} first.`)
    }
    for (const target of targets) {
      await this.checkCancel(id, task.id)
      try {
        await withGpu("remake: render", () => this.renderShot(id, target.index, task, step))
      } catch (error) {
        // A failed or lost submission is not followed again: the next render submits anew.
        // (Only an app restart keeps `pending`, to pick up a render ComfyUI is still making.)
        await setShot(id, target.index, (s) => void delete s.pending)
        throw error
      }
    }
    // Same policy as the generation worker: unload H3 when nothing else waits.
    const next = await this.nextTask().catch(() => undefined)
    if (FREE_AFTER_JOB && next?.task.action !== "render" && (await freeIfIdle().catch(() => false))) {
      log.info("Unloaded ComfyUI models after the last remake render")
    }
  }

  private async renderShot(id: string, index: number, task: Task, step: (text: string) => void) {
    const label = `Shot ${index + 1}`
    // Qwen must be gone before H3 loads.
    if (await qwenOurs()) {
      step(`${label}: stopping the Qwen editor`)
      await stopQwen()
    }
    while (await qwenUp()) {
      step(`${label}: waiting for the Qwen ComfyUI on ${QWEN_URL} to stop (not started by this app)`)
      await this.checkCancel(id, task.id)
      await sleep(10_000)
    }

    const project = await requireProject(id)
    const shot = project.shots[index]
    const pending = shot.pending
    const size = pending?.size ?? project.size
    const frames = h3Length(shotFrames(shot))
    const seed = pending?.seed ?? Math.floor(Math.random() * 2 ** 31)
    const prompt = pending?.prompt ?? renderPrompt(project, shot)
    const tag = `remake_${id.slice(0, 8)}_shot${String(index + 1).padStart(3, "0")}`
    const crop = project.analysis!.crop

    // The original sound from the shot's start, as long as the clip H3 makes.
    step(`${label}: cutting the sound guide`)
    const guide = `guides/shot_${String(index + 1).padStart(3, "0")}.wav`
    await mkdir(path.join(projectDir(id), "guides"), { recursive: true })
    await runHelper(["guide-audio", projectFile(id, "trim.mp4"), projectFile(id, guide), String(shot.start), String(frames / FPS)])

    step(`${label}: sending the keyframe and sound`)
    const keyframe = shot.keyframe!
    const firstFrame = await uploadImage(await readFile(projectFile(id, keyframe.file)), `${tag}_key.png`, "image/png")
    const audio = await uploadImage(await readFile(projectFile(id, guide)), `${tag}_guide.wav`, "audio/wav")
    await removeFiles(id, [guide])

    const request: H3Request = {
      prompt,
      seconds: frames / FPS,
      frames,
      seed,
      audio: true,
      firstFrame,
      guide: { audio, frameIdx: 0 },
      attention: H3_ATTENTION === "default" ? undefined : H3_ATTENTION,
      name: `${tag}_s${seed}`,
      ...matchSourceSize(crop),
    }

    let body: Uint8Array
    let width = request.width
    let height = request.height
    if (size === "1080p") {
      const model = await latentUpscaler()
      if (!model) throw new Error("1080p needs the H3 latent upscaler in ComfyUI, which is not installed.")
      const { first, full } = twoPassRemakeSizes(crop)
      Object.assign(request, first, { upscale: { model, full } })
      body = await this.twoPass(id, index, request as H3Request & { upscale: { model: string; full: typeof full } }, pending, task, step, label)
      width = full.width
      height = full.height
    } else {
      const graph = buildH3DraftGraph(request)
      const promptId = await this.submitOnce(id, index, pending?.promptIds[0], graph, 0, { seed, prompt, size, frames })
      this.current = { ...this.current!, promptId, graph, phase: undefined }
      const files = await this.follow(id, task, promptId, Date.now() + SHOT_TIMEOUT_MS, step, label)
      const video = files.find((file) => file.filename.endsWith(".mp4")) ?? files[0]
      if (!video) throw new Error("ComfyUI finished without a video file.")
      body = await readOutput(video)
      await removeComfyFiles([outputPath(video)]).catch(() => undefined)
    }

    const file = `renders/shot_${String(index + 1).padStart(3, "0")}_s${seed}.mp4`
    await mkdir(path.join(projectDir(id), "renders"), { recursive: true })
    await writeFile(projectFile(id, file), body)
    await replaceTake(id, index, "render", {
      file,
      seed,
      prompt,
      at: Date.now(),
      width,
      height,
      frames,
      seconds: frames / FPS,
      source: size === "1080p" ? "h3-1080p" : "h3",
    })
    // The keyframe and sound guide uploaded for this shot (stable names, re-sent on every render).
    await removeComfyFiles([uploadedPath(firstFrame), uploadedPath(audio)]).catch(() => undefined)
    log.info("Rendered a remake shot", { remake: id, shot: index + 1, seed, size, frames })
  }

  // ------------------------------------------------------ motion transfer

  /**
   * Wan2.2-Animate on the :8190 ComfyUI: each shot at 16 fps, one replacement
   * pass per character marked in the shot (each pass works on the previous
   * pass's output). Shots with nobody to replace keep the original picture.
   */
  private async motionRenders(id: string, project: Remake, targets: Shot[], task: Task, step: (text: string) => void) {
    const missingFiles = await wanAnimateMissing()
    if (missingFiles.length) {
      throw new Error(`Motion transfer needs Wan2.2-Animate; missing in the :8190 ComfyUI: ${missingFiles.join(", ")}.`)
    }
    if (!project.consent) {
      throw new Error("Tick the box that the replacements are fictional characters or people who agreed.")
    }
    const noRef = new Set<string>()
    for (const shot of targets) {
      for (const { character } of shotCast(project, shot)) {
        if (!character.refs[0]) noRef.add(character.name || character.id)
      }
    }
    if (noRef.size) {
      throw new Error(`Motion transfer needs a reference picture for: ${[...noRef].join(", ")} (Cast step).`)
    }
    try {
      for (const target of targets) {
        await this.checkCancel(id, task.id)
        await withGpu("remake: motion transfer", () => this.motionShot(id, target.index, task, step))
      }
    } finally {
      // Keep the :8190 server for a keyframe or render task right behind this one; otherwise give the RAM back.
      const next = await this.nextTask().catch(() => undefined)
      if (next?.task.action !== "keyframe" && next?.task.action !== "render" && (await qwenOurs())) {
        step("Stopping the Wan2.2-Animate ComfyUI")
        await stopQwen()
      }
    }
  }

  private async motionShot(id: string, index: number, task: Task, step: (text: string) => void) {
    const label = `Shot ${index + 1}`
    const project = await requireProject(id)
    const shot = project.shots[index]
    const crop = project.analysis!.crop
    const size = matchSourceSize(crop)
    const cast = shotCast(project, shot).map(({ character }) => character)
    const seed = Math.floor(Math.random() * 2 ** 31)
    const nnn = String(index + 1).padStart(3, "0")
    const tag = `remake_${id.slice(0, 8)}_shot${nnn}`
    const file = `renders/shot_${nnn}_s${seed}.mp4`
    const clipArgs = (dest: string, fps: number) => [
      "shot-clip",
      projectFile(id, "trim.mp4"),
      dest,
      String(shot.start),
      String(shot.seconds),
      "--fps",
      String(fps),
      "--crop",
      `${crop.w}:${crop.h}:${crop.x}:${crop.y}`,
      "--size",
      `${size.width}x${size.height}`,
    ]
    await mkdir(path.join(projectDir(id), "renders"), { recursive: true })

    if (!cast.length) {
      step(`${label}: nobody to replace; keeping the original picture`)
      const kept = await runHelper<{ frames: number }>(clipArgs(projectFile(id, file), FPS))
      await replaceTake(id, index, "render", {
        file,
        seed: 0,
        prompt: "(original shot: nobody to replace)",
        at: Date.now(),
        ...size,
        frames: kept.frames,
        seconds: kept.frames / FPS,
        source: "original",
      })
      return
    }

    step(`${label}: cutting the shot at ${WAN_FPS} fps`)
    await mkdir(path.join(projectDir(id), "wan"), { recursive: true })
    const input = `wan/shot_${nnn}_in.mp4`
    const made: string[] = [input]
    try {
      const clip = await runHelper<{ frames: number }>(clipArgs(projectFile(id, input), WAN_FPS))
      let current = input
      let frames = clip.frames
      const prompts: string[] = []
      for (const [pass, character] of cast.entries()) {
        await this.checkCancel(id, task.id)
        const who = character.name || `character ${pass + 1}`
        const passLabel = `${label}, ${who} (${pass + 1}/${cast.length})`
        // H3 work arrived on the shared ComfyUI: give the RAM back first.
        if ((await qwenUp()) && (await h3QueueLength()) > 0 && (await qwenOurs())) {
          step(`${passLabel}: H3 jobs arrived; stopping the Wan2.2-Animate ComfyUI until they finish`)
          await stopQwen()
        }
        await startQwen((text) => step(`${passLabel}: ${text}`), Date.now() + MOTION_PASS_TIMEOUT_MS, "the Wan2.2-Animate ComfyUI")

        step(`${passLabel}: sending the reference picture`)
        const refFile = character.refs[0]
        const extension = refFile.split(".").pop() ?? "png"
        const ref = await uploadImage(
          await readFile(projectFile(id, refFile)),
          `${tag}_wan${pass + 1}_ref.${extension}`,
          extension === "jpg" ? "image/jpeg" : `image/${extension}`,
          QWEN_URL
        )
        const prompt = motionPrompt(project, shot, character)
        const graph = buildWanAnimateGraph({
          video: projectFile(id, current),
          frames,
          ref,
          prompt,
          seed,
          ...size,
          name: `${tag}_wan${pass + 1}_s${seed}`,
        })
        const promptId = await submit(graph, CLIENT_ID, QWEN_URL)
        log.info("Submitted a motion-transfer pass", { remake: id, shot: index + 1, pass: pass + 1, promptId, seed, frames })
        const files = await waitPrompt(
          promptId,
          QWEN_URL,
          Date.now() + MOTION_PASS_TIMEOUT_MS,
          (text) => step(`${passLabel}: ${text}`),
          async (state) => {
            if (state !== "queued") return
            const latest = await readProject(id)
            if (latest?.tasks.find((candidate) => candidate.id === task.id)?.cancelRequested) {
              await dequeue(promptId, QWEN_URL)
              throw new CancelledError()
            }
          }
        ).finally(() => removeSideFiles({ inputs: [ref] }).catch(() => undefined))
        const video = files.find((output) => output.filename.endsWith(".mp4")) ?? files[0]
        if (!video) throw new Error("Wan2.2-Animate finished without a video file.")
        const body = await readOutput(video, QWEN_URL)
        await removeSideFiles({ outputs: files }).catch(() => undefined)
        current = `wan/shot_${nnn}_pass${pass + 1}.mp4`
        made.push(current)
        await writeFile(projectFile(id, current), body)
        frames = wanLength(frames)
        prompts.push(prompt)
      }
      await copyFile(projectFile(id, current), projectFile(id, file))
      await replaceTake(id, index, "render", {
        file,
        seed,
        prompt: prompts.join("\n\n"),
        at: Date.now(),
        ...size,
        frames,
        seconds: frames / WAN_FPS,
        source: "wan",
      })
      log.info("Motion-transferred a remake shot", { remake: id, shot: index + 1, seed, passes: cast.length, frames })
    } finally {
      await removeFiles(id, made).catch(() => undefined)
    }
  }

  /** 1080p: the app's two-pass path (job A, latent copy, /free, job B decode), with the sound guide. */
  private async twoPass(
    id: string,
    index: number,
    request: H3Request & { upscale: { model: string; full: { width: number; height: number } } },
    pending: Shot["pending"],
    task: Task,
    step: (text: string) => void,
    label: string
  ) {
    const deadline = Date.now() + TWO_PASS_TIMEOUT_MS
    const meta = { seed: request.seed, prompt: request.prompt, size: "1080p" as const, frames: request.frames! }
    const graphA = buildTwoPassJobA(request)
    const promptA = await this.submitOnce(id, index, pending?.promptIds[0], graphA, 0, meta)
    this.current = { ...this.current!, promptId: promptA, graph: graphA, phase: undefined }
    const filesA = await this.follow(id, task, promptA, deadline, step, label)
    const latent = filesA.find((file) => file.field === "latents")
    const audio = filesA.find((file) => file.field === "audio")
    if (!latent) throw new Error("ComfyUI finished job A without a latent file.")
    const latentName = `${request.name}_v.latent`
    try {
      if (!pending?.promptIds[1]) {
        step(`${label}: freeing memory`)
        await copyToInput(latent, latentName)
        await freeWhenIdle(deadline, (text) => step(`${label}: ${text}`))
      }
      const graphB = buildTwoPassJobB(latentName, request.name)
      const promptB = await this.submitOnce(id, index, pending?.promptIds[1], graphB, 1, meta)
      this.current = { ...this.current!, promptId: promptB, graph: graphB, phase: undefined }
      const filesB = await this.follow(id, task, promptB, deadline, step, label)
      const silent = filesB.find((file) => file.filename.endsWith(".mp4")) ?? filesB[0]
      if (!silent) throw new Error("ComfyUI finished the 1080p decode without a video file.")
      step(`${label}: exporting 1080p`)
      const body = await exportTwoPass({
        silent: await readOutput(silent),
        audio: audio ? await readOutput(audio) : undefined,
        full: request.upscale.full,
        // No crop here: Assemble crops every shot back to the picture's shape.
        output: request.upscale.full,
        loudnorm: false,
      })
      await removeComfyFiles([outputPath(silent), ...(audio ? [outputPath(audio)] : [])]).catch(() => undefined)
      return body
    } finally {
      await removeComfyFiles([inputPath(latentName), outputPath(latent)]).catch((error) =>
        log.warn("Removing the 1080p latent files failed", { remake: id, error })
      )
    }
  }

  /** The recorded prompt id (after a restart), or a new submission recorded in shot.pending. */
  private async submitOnce(
    id: string,
    index: number,
    known: string | undefined,
    graph: Graph,
    slot: number,
    meta: { seed: number; prompt: string; size: Remake["size"]; frames: number }
  ) {
    if (known) {
      if ((await promptState(known)).state === "missing") {
        await setShot(id, index, (s) => void delete s.pending)
        throw new LostError()
      }
      return known
    }
    const promptId = await submit(graph, CLIENT_ID)
    await setShot(id, index, (s) => {
      const ids = [...(s.pending?.promptIds ?? [])]
      ids[slot] = promptId
      s.pending = { ...meta, promptIds: ids }
    })
    log.info("Submitted a remake render to ComfyUI", { remake: id, shot: index + 1, promptId, slot })
    return promptId
  }

  /** Follows our prompt; a cancel takes it off the queue if it has not started. */
  private async follow(
    id: string,
    task: Task,
    promptId: string,
    deadline: number,
    step: (text: string) => void,
    label: string
  ) {
    return waitPrompt(promptId, COMFY_URL, deadline, (text) => step(`${label}: ${text}`), async (state) => {
      if (state === "queued") {
        const project = await readProject(id)
        if (project?.tasks.find((candidate) => candidate.id === task.id)?.cancelRequested) {
          await dequeue(promptId)
          const shot = project.shots.find((s) => s.pending?.promptIds.includes(promptId))
          if (shot) await setShot(id, shot.index, (s) => void delete s.pending)
          throw new CancelledError()
        }
      }
    })
  }
}

// ---------------------------------------------------------------- helpers

async function requireProject(id: string) {
  const project = await readProject(id)
  if (!project) throw new Error("This remake no longer exists.")
  return project
}

async function patchTask(id: string, taskId: string, patch: Partial<Task>) {
  await updateProject(id, (project) => {
    const task = project.tasks.find((candidate) => candidate.id === taskId)
    if (task) Object.assign(task, patch)
  })
}

async function setShot(id: string, index: number, change: (shot: Shot) => void) {
  await updateProject(id, (project) => {
    const shot = project.shots[index]
    if (shot) change(shot)
  })
}

/**
 * Puts a new keyframe or render on a shot (a render also ends its pending
 * ComfyUI submission) and deletes the take it replaces: only the latest take
 * is shown and used, and the disk is small.
 */
async function replaceTake(id: string, index: number, kind: "keyframe" | "render", take: Take) {
  let previous: string | undefined
  await setShot(id, index, (s) => {
    previous = s[kind]?.file
    s[kind] = take
    if (kind === "render") delete s.pending
  })
  if (previous && previous !== take.file) await removeFiles(id, [previous])
}

/** A shot with nobody to replace (and no style) keeps its own first frame. */
export async function keepOriginalFrame(id: string, index: number) {
  const project = await requireProject(id)
  const shot = project.shots[index]
  const file = `keyframes/shot_${String(index + 1).padStart(3, "0")}_original.png`
  await mkdir(path.join(projectDir(id), "keyframes"), { recursive: true })
  await copyFile(projectFile(id, shot.image), projectFile(id, file))
  await replaceTake(id, index, "keyframe", { file, seed: 0, prompt: "(original frame)", at: Date.now(), source: "original" })
}

async function waitPrompt(
  promptId: string,
  base: string,
  deadline: number,
  step: (text: string) => void,
  onPoll?: (state: string) => Promise<void>
): Promise<OutputFile[]> {
  while (Date.now() < deadline) {
    const state = await promptState(promptId, base).catch((error) => {
      log.warn("ComfyUI status check failed", { error })
      return undefined
    })
    if (state?.state === "done") return state.files
    if (state?.state === "failed") throw new Error(state.error)
    if (state?.state === "missing") throw new LostError()
    if (state) await onPoll?.(state.state)
    if (state?.state === "queued") {
      step(state.ahead > 0 ? `waiting for the GPU (${state.ahead} ${state.ahead === 1 ? "job" : "jobs"} ahead)` : "starting")
    } else if (state?.state === "running") {
      step("generating")
    }
    await sleep(STATUS_POLL_MS)
  }
  throw new Error("Timed out.")
}

async function freeWhenIdle(deadline: number, step: (text: string) => void) {
  while (Date.now() < deadline) {
    const queue = await getQueue().catch(() => undefined)
    const ahead = queue ? queue.queue_running.length + queue.queue_pending.length : -1
    if (ahead === 0 && (await freeIfIdle().catch(() => false))) {
      step("freeing memory")
      await sleep(FREE_SETTLE_MS)
      return
    }
    step(ahead > 0 ? `freeing memory (waiting for ${ahead} ${ahead === 1 ? "job" : "jobs"})` : "freeing memory")
    await sleep(STATUS_POLL_MS)
  }
  throw new Error("Timed out.")
}

/** Everything made from the trimmed clip: gone when the clip changes. */
function clearDownstream(project: Remake) {
  project.analysis = undefined
  project.shots = []
  project.lines = []
  project.output = undefined
}

async function clearDownstreamFiles(id: string) {
  const dir = projectDir(id)
  for (const folder of ["shots", "keyframes", "renders", "guides", "wan"]) {
    await rm(path.join(dir, folder), { recursive: true, force: true })
  }
  await removeFiles(id, ["remake.mp4", "side_by_side.mp4"])
}

/** Waits (cancellable) until MemAvailable is at least MIN_RAM_GB. */
async function waitForRam(id: string, task: Task, step: (text: string) => void, what: string) {
  for (;;) {
    const free = await availableRamGb()
    if (free >= MIN_RAM_GB) return
    step(`Waiting for free RAM before ${what} (${free.toFixed(1)} GB free; needs ${MIN_RAM_GB} GB so ComfyUI keeps its room)`)
    const latest = await readProject(id)
    if (latest?.tasks.find((candidate) => candidate.id === task.id)?.cancelRequested) throw new CancelledError()
    await sleep(10_000)
  }
}

async function download(id: string, task: Task, step: (text: string) => void) {
  if (!task.url) throw new Error("No URL.")
  await waitForRam(id, task, step, "the download")
  const result = await runHelper<{
    file: string
    title: string
    duration: number
    width: number
    height: number
    fps: number
    hasAudio: boolean
  }>(["download", task.url, projectDir(id)], { onStep: step, timeoutMs: 60 * 60 * 1000 })
  await clearDownstreamFiles(id)
  await removeFiles(id, ["trim.mp4"])
  await updateProject(id, (project) => {
    project.source = {
      kind: "url",
      url: task.url,
      title: result.title,
      file: "source.mp4",
      duration: result.duration,
      width: result.width,
      height: result.height,
      fps: result.fps,
      hasAudio: result.hasAudio,
    }
    if (project.title === "Untitled remake" && result.title) project.title = result.title.slice(0, 120)
    project.trim = { start: 0, end: Math.min(result.duration, 30) }
    project.trimmed = undefined
    clearDownstream(project)
  })
}

async function trim(id: string, task: Task, step: (text: string) => void) {
  const project = await requireProject(id)
  if (!project.source) throw new Error("Add a source clip first.")
  await waitForRam(id, task, step, "cutting")
  const result = await runHelper<{
    file: string
    start: number
    end: number
    duration: number
    width: number
    height: number
    fps: number
  }>(
    ["trim", projectFile(id, "source.mp4"), projectFile(id, "trim.mp4"), String(project.trim.start), String(project.trim.end)],
    { onStep: step, timeoutMs: 30 * 60 * 1000 }
  )
  await clearDownstreamFiles(id)
  await updateProject(id, (p) => {
    p.trimmed = { ...result, file: "trim.mp4" }
    clearDownstream(p)
  })
}

type Analysis = NonNullable<Remake["analysis"]> & {
  shots: Omit<Shot, "description" | "characters">[]
  lines: { id: string; start: number; end: number; text: string }[]
}

async function analyze(id: string, task: Task, step: (text: string) => void) {
  const project = await requireProject(id)
  if (!project.trimmed) throw new Error("Cut the part to remake first (Trim).")
  const transcript = task.transcript !== false
  await waitForRam(id, task, step, transcript ? "the transcript" : "finding the cuts")
  await rm(path.join(projectDir(id), "keyframes"), { recursive: true, force: true })
  await rm(path.join(projectDir(id), "renders"), { recursive: true, force: true })
  await runHelper(
    [
      "analyze",
      projectFile(id, "trim.mp4"),
      projectDir(id),
      "--threshold",
      String(task.threshold ?? 0.3),
      ...(transcript ? [] : ["--no-transcript"]),
    ],
    { onStep: step, timeoutMs: 60 * 60 * 1000 }
  )
  const data = JSON.parse(await readFile(path.join(projectDir(id), "analysis.json"), "utf8")) as Analysis
  await updateProject(id, (p) => {
    p.analysis = {
      width: data.width,
      height: data.height,
      fps: data.fps,
      duration: data.duration,
      crop: data.crop,
      threshold: data.threshold,
      minShot: data.minShot,
      maxShot: data.maxShot,
      rawCuts: data.rawCuts,
      timing: data.timing,
      speech: data.speech,
    }
    p.shots = data.shots.map((shot) => ({ ...shot, description: "", characters: [] }))
    p.lines = data.lines.map((line) => ({ id: line.id, start: line.start, end: line.end, text: line.text, speaker: null }))
    p.output = undefined
  })
}

async function assemble(id: string, task: Task, step: (text: string) => void) {
  const project = await requireProject(id)
  if (!project.trimmed || !project.analysis) throw new Error("Analyze the clip first.")
  if (!project.shots.some((shot) => shot.render)) throw new Error("Render at least one shot first.")
  await waitForRam(id, task, step, "joining the shots")
  const plan = {
    outdir: projectDir(id),
    clip: projectFile(id, "trim.mp4"),
    crop: project.analysis.crop,
    bars: project.bars,
    shots: project.shots.map((shot) => ({
      index: shot.index,
      start: shot.start,
      end: shot.end,
      render: shot.render ? projectFile(id, shot.render.file) : undefined,
    })),
  }
  const planFile = path.join(projectDir(id), "assemble.json")
  await writeFile(planFile, JSON.stringify(plan, null, 1))
  const result = await runHelper<{
    file: string
    side: string
    width: number
    height: number
    seconds: number
    missing: number[]
  }>(["assemble", planFile], { onStep: step, timeoutMs: 60 * 60 * 1000 })
  await updateProject(id, (p) => {
    p.output = {
      file: result.file,
      side: result.side,
      at: Date.now(),
      width: result.width,
      height: result.height,
      seconds: result.seconds,
      missing: result.missing,
    }
  })
}

const globalForRemake = globalThis as { __remakeWorker?: RemakeWorker }

export function startRemakeWorker() {
  if (globalForRemake.__remakeWorker) return
  globalForRemake.__remakeWorker = new RemakeWorker()
  void globalForRemake.__remakeWorker.start()
  log.info("Remake worker started")
}

export function wakeRemakeWorker() {
  globalForRemake.__remakeWorker?.wake()
}

/** A task's live step, for the API. */
export function taskStep(taskId: string) {
  return getStep(taskId)
}

/**
 * Does Scene Remake have work queued or running that uses the :8190 ComfyUI
 * (keyframes, or renders with motion transfer)? Recast asks before it stops
 * that server, so the two do not stop it under each other.
 */
export async function remakeNeedsSecondServer() {
  for (const project of await listProjects()) {
    for (const task of project.tasks) {
      if (task.status !== "queued" && task.status !== "running") continue
      if (task.action === "keyframe" || (task.action === "render" && project.engine === "motion")) return true
    }
  }
  return false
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
