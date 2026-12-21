import { asc, eq } from "drizzle-orm"

import {
  dimensions,
  isTwoPass,
  RESOLUTION_LABELS,
  twoPassSizes,
  type AspectRatio,
  type Resolution,
} from "@/lib/catalog"
import { getDb, schema } from "@/lib/db"
import type { GenerationRow } from "@/lib/db/schema"
import { completeGeneration, failGeneration } from "@/lib/generations"
import {
  buildH3Graph,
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
  type H3Request,
  type OutputFile,
} from "@/lib/local/comfy"
import { copyToInput, inputPath, outputPath, removeComfyFiles } from "@/lib/local/comfy-files"
import { exportTwoPass, LOUDNORM, normalizeLoudness } from "@/lib/local/export"
import { gpuHolder, withGpu } from "@/lib/local/gpu-lock"
import { log } from "@/lib/local/log"
import { cinemaPrompt, lipsyncPrompt, marketingPrompt, videoPrompt } from "@/lib/local/prompts"
import { interpolationStep, LATENT_UPSCALER, latentUpscaler } from "@/lib/local/quality"
import { clearStep, setStep } from "@/lib/local/steps"
import { listObjects, readObject, deleteObject, UPLOADS_ROOT, UPLOAD_TTL_MS } from "@/lib/storage"

/**
 * The local stand-in for upstream's Trigger.dev tasks. One loop per server
 * process takes the oldest pending generation, runs it on ComfyUI and stores
 * the result. The ComfyUI prompt id is saved in `run_id`, so after a restart
 * the job is picked up where it was (still queued, running or finished in
 * ComfyUI); if ComfyUI lost it (restart, out of memory) it fails with that
 * reason. 1080p is two ComfyUI jobs (generate, then decode); `run_id` holds
 * both ids, "comfy:<A>|<B>". Closing the tab changes nothing: the browser only
 * reads rows.
 */

/** Kinds that have a local model. The route refuses the rest. */
export const LOCAL_KINDS = ["video", "cinema", "lipsync", "marketing"] as const

const CLIENT_ID = "openstudio-local"
const IDLE_POLL_MS = 3000
const STATUS_POLL_MS = 3000
/** Wall-clock limit on one clip, waiting for other people's jobs included. */
const JOB_TIMEOUT_MS = 90 * 60 * 1000
/** 1080p two-pass: ~27 min per 5 s by itself (measured), plus waiting for others. */
const TWO_PASS_TIMEOUT_MS = 4 * 60 * 60 * 1000
/** Pause after /free before the 1080p decode job, as hd1080_split.py does. */
const FREE_SETTLE_MS = 10_000
const SWEEP_EVERY_MS = 60 * 60 * 1000
/** Unload ComfyUI's models after our last job so other projects get the RAM back. */
const FREE_AFTER_JOB = process.env.OPENSTUDIO_FREE_AFTER_JOB !== "0"

/** Which ComfyUI node class is running, as words for the browser. */
const NODE_STEPS: Record<string, string> = {
  UNETLoader: "Loading the video model",
  LoraLoaderModelOnly: "Loading the video model",
  CLIPLoader: "Loading the text encoder",
  VAELoader: "Loading the decoders",
  LoadImage: "Reading your frames",
  ImageScale: "Reading your frames",
  MiniMaxH3ImageToVideo: "Reading the prompt",
  SamplerCustomAdvanced: "Generating",
  VAEDecode: "Decoding the video",
  VAEDecodeTiled: "Decoding the video",
  LatentUpscaleModelLoader: "Loading the upscaler",
  LTXVSeparateAVLatent: "Saving the latent",
  SaveLatent: "Saving the latent",
  SaveAudio: "Saving the sound",
  LoadLatent: "Decoding at 1080p",
  VAEDecodeAudio: "Decoding the sound",
  FrameInterpolate: "Smoothing motion",
  CreateVideo: "Saving",
  SaveVideo: "Saving",
}

type Graph = ReturnType<typeof buildH3Graph>
type Size = { width: number; height: number }

class RemovedError extends Error {}

/** ComfyUI forgot our prompt: it restarted while the clip was queued or running. */
class LostError extends Error {
  constructor() {
    super(
      "Lost: ComfyUI restarted while this clip was queued or running (it may have run out of memory). Try again."
    )
  }
}

class Worker {
  private wakeUp?: () => void
  private lastSweep = 0
  /** Our prompt id → its graph, so websocket node ids can be named. */
  private running?: {
    promptId: string
    generationId: string
    graph: Graph
    /** The titled stage that is sampling ("Generating", "Refining at full size"). */
    phase?: string
  }

  start() {
    watchProgress(CLIENT_ID, (event) => {
      const job = this.running
      if (!job || (event.promptId && event.promptId !== job.promptId)) return
      if (event.node) {
        const entry = job.graph[event.node]
        if (entry?._meta?.title) job.phase = entry._meta.title
        const step = entry?._meta?.title ?? NODE_STEPS[entry?.class_type ?? ""]
        if (step) setStep(job.generationId, step)
      }
      if (event.value !== undefined && event.max) {
        setStep(job.generationId, `${job.phase ?? "Generating"} · step ${event.value}/${event.max}`)
      }
    })
    void this.loop()
  }

  /** Called when a generation is created, so it starts without waiting a tick. */
  wake() {
    this.wakeUp?.()
  }

  private async loop() {
    for (;;) {
      try {
        await this.tick()
      } catch (error) {
        log.error("Worker tick failed", { error })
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

  private async tick() {
    if (Date.now() - this.lastSweep > SWEEP_EVERY_MS) {
      this.lastSweep = Date.now()
      await sweepUploads().catch((error) => log.warn("Sweeping uploads failed", { error }))
    }

    const [row] = await getDb()
      .select()
      .from(schema.generations)
      .where(eq(schema.generations.status, "pending"))
      .orderBy(asc(schema.generations.createdAt))
      .limit(1)
    if (!row) return

    // Scene Remake may hold the GPU (its Qwen keyframe editor and H3 must not be loaded together).
    const holder = gpuHolder()
    if (holder && holder.who !== "generation") setStep(row.id, `Waiting for Scene Remake (${holder.who.replace("remake: ", "")})`)
    await withGpu("generation", () => this.run(row))

    if (FREE_AFTER_JOB && !(await hasPending())) {
      const freed = await freeIfIdle().catch(() => false)
      if (freed) log.info("Unloaded ComfyUI models after the last job")
    }
  }

  private async run(row: GenerationRow) {
    const started = Date.now()
    try {
      if (row.removedAt && !row.runId) throw new RemovedError()
      setStep(row.id, "Preparing")
      const request = await buildRequest(row)
      const body = request.upscale
        ? await this.runTwoPass(row, { ...request, upscale: request.upscale }, started)
        : await this.runOne(row, request, started)
      await completeGeneration(row, [{ body, contentType: "video/mp4" }])
      log.info("Generation completed", {
        generation: row.id,
        seconds: Math.round((Date.now() - started) / 1000),
        bytes: body.length,
      })
    } catch (error) {
      if (error instanceof RemovedError) {
        await getDb().delete(schema.generations).where(eq(schema.generations.id, row.id))
        log.info("Dropped a generation removed before it ran", { generation: row.id })
      } else {
        const message = error instanceof Error ? error.message : "The generation failed."
        if (error instanceof LostError) log.warn("ComfyUI lost the prompt", { generation: row.id })
        log.error("Generation failed", { generation: row.id, error: message })
        await failGeneration(row.id, message)
      }
    } finally {
      this.running = undefined
      clearStep(row.id)
    }
  }

  /** 480p / 768p: one ComfyUI job that decodes the clip itself. */
  private async runOne(row: GenerationRow, request: ClipRequest, started: number) {
    const graph = buildH3Graph(request)
    const [known] = runIds(row.runId)
    const promptId = await this.submitOnce(row, known, graph, "comfy:", {
      kind: row.kind,
      size: `${request.width}x${request.height}`,
      seconds: request.seconds,
    })
    this.running = { promptId, generationId: row.id, graph }
    const files = await this.waitFor(row.id, promptId, started + JOB_TIMEOUT_MS)
    setStep(row.id, "Saving")
    const video = files.find((file) => file.filename.endsWith(".mp4")) ?? files[0]
    if (!video) throw new Error("ComfyUI finished without a video file.")
    const body = await readOutput(video)
    if (!request.audio || !LOUDNORM) return body
    setStep(row.id, "Levelling the sound")
    return normalizeLoudness(body)
  }

  /**
   * 1080p, ported from a standalone script that was measured first: job A
   * generates and refines and saves the video latent (+ the sound as FLAC);
   * the latent is copied into ComfyUI's input folder; once the queue is empty
   * ComfyUI unloads everything (/free); job B decodes the latent with only the
   * VAE in memory; ffmpeg crops to 1920x1080 and adds the sound. Measured on
   * this PC: 1532.6 s + 90.1 s for 5 s (2026-12-19).
   */
  private async runTwoPass(
    row: GenerationRow,
    request: ClipRequest & { upscale: NonNullable<ClipRequest["upscale"]> },
    started: number
  ) {
    const deadline = started + TWO_PASS_TIMEOUT_MS
    const { full } = request.upscale
    const output = request.output ?? full
    const latentName = `${row.id}_v.latent`
    let [promptA, promptB] = runIds(row.runId)

    const graphA = buildTwoPassJobA(request)
    promptA = await this.submitOnce(row, promptA, graphA, "comfy:", {
      kind: row.kind,
      size: `${request.width}x${request.height}`,
      twoPass: `${full.width}x${full.height} → ${output.width}x${output.height}`,
      job: "A",
      seconds: request.seconds,
    })
    this.running = { promptId: promptA, generationId: row.id, graph: graphA }
    const filesA = await this.waitFor(row.id, promptA, deadline)
    const latent = filesA.find((file) => file.field === "latents")
    const audio = filesA.find((file) => file.field === "audio")
    if (!latent) throw new Error("ComfyUI finished job A without a latent file.")

    try {
      const graphB = buildTwoPassJobB(latentName, row.id)
      if (!promptB) {
        setStep(row.id, "Freeing memory")
        await copyToInput(latent, latentName)
        await this.freeWhenIdle(row.id, deadline)
      }
      promptB = await this.submitOnce(row, promptB, graphB, `comfy:${promptA}|`, {
        job: "B",
        latent: latentName,
      })
      this.running = { promptId: promptB, generationId: row.id, graph: graphB }
      const filesB = await this.waitFor(row.id, promptB, deadline)
      const silent = filesB.find((file) => file.filename.endsWith(".mp4")) ?? filesB[0]
      if (!silent) throw new Error("ComfyUI finished the 1080p decode without a video file.")

      setStep(row.id, "Exporting 1080p")
      return await exportTwoPass({
        silent: await readOutput(silent),
        audio: audio && request.audio ? await readOutput(audio) : undefined,
        full,
        output,
      })
    } finally {
      // Both .latent copies (the output and the one LoadLatent read).
      await removeComfyFiles([inputPath(latentName), outputPath(latent)]).catch((error) =>
        log.warn("Removing the 1080p latent files failed", { generation: row.id, error })
      )
    }
  }

  /**
   * The prompt id for a graph: the one already recorded (after an app
   * restart), or a new submission recorded as `<prefix><id>` in run_id.
   */
  private async submitOnce(
    row: GenerationRow,
    known: string | undefined,
    graph: Graph,
    prefix: string,
    details: Record<string, unknown>
  ) {
    // If ComfyUI no longer knows a recorded prompt it restarted (its history
    // lives in memory), maybe out of memory: fail rather than send it again.
    if (known) {
      if ((await promptState(known)).state === "missing") throw new LostError()
      return known
    }
    const promptId = await submit(graph, CLIENT_ID)
    await getDb()
      .update(schema.generations)
      .set({ runId: `${prefix}${promptId}` })
      .where(eq(schema.generations.id, row.id))
    log.info("Submitted to ComfyUI", { generation: row.id, promptId, ...details })
    return promptId
  }

  /** Waits for an empty ComfyUI queue, then unloads its models (/free). */
  private async freeWhenIdle(generationId: string, deadline: number) {
    while (Date.now() < deadline) {
      const queue = await getQueue().catch(() => undefined)
      const ahead = queue ? queue.queue_running.length + queue.queue_pending.length : -1
      if (ahead === 0 && (await freeIfIdle().catch(() => false))) {
        log.info("Unloaded ComfyUI models before the 1080p decode", { generation: generationId })
        setStep(generationId, "Freeing memory")
        await new Promise((resolve) => setTimeout(resolve, FREE_SETTLE_MS))
        return
      }
      setStep(
        generationId,
        ahead > 0
          ? `Freeing memory (waiting for ${ahead} ${ahead === 1 ? "job" : "jobs"})`
          : "Freeing memory"
      )
      await new Promise((resolve) => setTimeout(resolve, STATUS_POLL_MS))
    }
    throw new Error("The generation timed out.")
  }

  /** Follows our prompt until ComfyUI has the result. */
  private async waitFor(
    generationId: string,
    promptId: string,
    deadline: number
  ): Promise<OutputFile[]> {
    while (Date.now() < deadline) {
      const state = await promptState(promptId).catch((error) => {
        log.warn("ComfyUI status check failed", { error })
        return undefined
      })

      if (state?.state === "done") return state.files
      if (state?.state === "failed") throw new Error(state.error)
      if (state?.state === "missing") throw new LostError()
      if (state?.state === "queued") {
        // The member removed it before it started: take ours off the queue.
        if (await isRemoved(generationId)) {
          await dequeue(promptId)
          throw new RemovedError()
        }
        setStep(
          generationId,
          state.ahead > 0
            ? `Waiting for the GPU (${state.ahead} ${state.ahead === 1 ? "job" : "jobs"} ahead)`
            : "Starting"
        )
      }
      await new Promise((resolve) => setTimeout(resolve, STATUS_POLL_MS))
    }
    throw new Error("The generation timed out.")
  }
}

/** The ComfyUI prompt ids recorded in run_id: "comfy:<A>" or "comfy:<A>|<B>". */
function runIds(runId: string | null): [string | undefined, string | undefined] {
  if (!runId?.startsWith("comfy:")) return [undefined, undefined]
  const [a, b] = runId.slice(6).split("|")
  return [a || undefined, b || undefined]
}

async function hasPending() {
  const rows = await getDb()
    .select({ id: schema.generations.id })
    .from(schema.generations)
    .where(eq(schema.generations.status, "pending"))
    .limit(1)
  return rows.length > 0
}

async function isRemoved(id: string) {
  const [row] = await getDb()
    .select({ removedAt: schema.generations.removedAt })
    .from(schema.generations)
    .where(eq(schema.generations.id, id))
  return !row || Boolean(row.removedAt)
}

/** Copies a stored upload into ComfyUI's input folder. */
async function frameFor(key: string) {
  const extension = key.split(".").pop() ?? "png"
  const type = extension === "jpg" ? "image/jpeg" : `image/${extension}`
  return uploadImage(await readObject(key), key.split("/").pop()!, type)
}

/** An H3 request plus what the worker does after ComfyUI: the 1080p crop. */
type ClipRequest = H3Request & { output?: Size }

/** The clip size; for 1080p, the half-size pass plus the upscale plan. */
async function sizeFor(
  resolution: Resolution,
  aspectRatio: AspectRatio
): Promise<Pick<ClipRequest, "width" | "height" | "upscale" | "output">> {
  if (!isTwoPass(resolution)) return dimensions(resolution, aspectRatio)
  const model = await latentUpscaler()
  if (!model) {
    throw new Error(
      `${RESOLUTION_LABELS[resolution]} needs the H3 latent upscaler (${LATENT_UPSCALER} in ComfyUI's models/latent_upscale_models/), which is not installed.`
    )
  }
  const { first, full, output } = twoPassSizes(resolution, aspectRatio)
  return { ...first, upscale: { model, full }, output }
}

/** Turns a generation's settings into one H3 clip request. */
async function buildRequest(row: GenerationRow): Promise<ClipRequest> {
  const settings = row.settings
  const seed = Math.floor(Math.random() * 2 ** 31)
  const base = { seed, name: row.id, interpolate: await interpolationStep() }

  switch (settings.kind) {
    case "video": {
      if (settings.enhance) log.info("Enhance is on but there is no local LLM; using the prompt as written")
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: videoPrompt(settings),
        seconds: settings.duration,
        audio: settings.audio,
        firstFrame: settings.startFrame && (await frameFor(settings.startFrame)),
        lastFrame: settings.endFrame && (await frameFor(settings.endFrame)),
      }
    }
    case "cinema":
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: cinemaPrompt(settings),
        seconds: settings.duration,
        audio: settings.audio,
        firstFrame: settings.startFrame && (await frameFor(settings.startFrame)),
      }
    case "lipsync":
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: lipsyncPrompt(settings),
        seconds: settings.duration,
        audio: true,
        firstFrame: await frameFor(settings.portrait),
      }
    case "marketing":
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: marketingPrompt(settings),
        seconds: settings.duration,
        audio: true,
        firstFrame: await frameFor(settings.products[0]),
      }
    default:
      throw new Error(
        `${settings.kind} needs a model that is not installed on this PC (see MODELS.md).`
      )
  }
}

/** Upstream's sweep-uploads task: references are kept for a day. */
async function sweepUploads() {
  const expired = Date.now() - UPLOAD_TTL_MS
  for (const object of await listObjects(UPLOADS_ROOT)) {
    if (object.modifiedAt.getTime() < expired) await deleteObject(object.key)
  }
}

const globalForWorker = globalThis as { __worker?: Worker }

/** Starts the one worker of this process. */
export function startWorker() {
  if (globalForWorker.__worker) return
  globalForWorker.__worker = new Worker()
  globalForWorker.__worker.start()
  log.info("Generation worker started")
}

export function wakeWorker() {
  globalForWorker.__worker?.wake()
}
